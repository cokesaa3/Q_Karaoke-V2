import * as Tone from 'tone';

/**
 * Web Audio Engine for Karaoke:
 * - Real-time Microphone input with Gain and Delay/Echo effects
 * - Synthesized Party SFX (Applause, Cheering, Horn, Chime) with zero external dependencies
 * - Real-Time Live Audio DSP:
 *   1. AI Vocal Cut Filter on the active playing video (Mid-Side Phase Inversion + Vocal Notch + Bass/Air Restoration)
 *   2. Real-Time Pitch / Key Shifter (-4 to +4 semitones) without changing playback speed
 */

class AudioEngine {
  private audioCtx: AudioContext | null = null;

  // Microphone
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGain: GainNode | null = null;
  private micPitchShift: Tone.PitchShift | null = null;
  private delayNode: DelayNode | null = null;
  private feedbackGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private isMicActive = false;

  // Video Audio Stream & DSP Nodes
  private videoStream: MediaStream | null = null;
  private videoSource: MediaStreamAudioSourceNode | null = null;
  private videoInputGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private vocalCutBus: GainNode | null = null;
  private pitchShiftNode: Tone.PitchShift | null = null;
  private videoMasterGain: GainNode | null = null;
  private isVideoHooked = false;
  private currentPitch = 0;
  private isVocalCutActive = false;
  private localAudio: HTMLAudioElement | null = null;
  private localObjectUrl: string | null = null;
  private localSource: MediaElementAudioSourceNode | null = null;
  private localPitch: Tone.PitchShift | null = null;
  private localDry: GainNode | null = null;
  private localWet: GainNode | null = null;

  async loadLocalAudio(file: File, onEnded?: () => void): Promise<void> {
    this.stopLocalAudio();
    const ctx = this.initContext();
    await ctx.resume();
    const objectUrl = URL.createObjectURL(file);
    this.localObjectUrl = objectUrl;
    const audio = new Audio(objectUrl);
    audio.crossOrigin = 'anonymous';
    audio.onended = () => onEnded?.();
    this.localAudio = audio;
    this.localSource = ctx.createMediaElementSource(audio);
    const input = ctx.createGain();
    this.localSource.connect(input);
    this.localDry = ctx.createGain(); this.localDry.gain.value = this.isVocalCutActive ? 0 : 1; input.connect(this.localDry);
    const splitter = ctx.createChannelSplitter(2); input.connect(splitter);
    const left = ctx.createGain(); left.gain.value = 0.5; splitter.connect(left, 0);
    const right = ctx.createGain(); right.gain.value = -0.5; splitter.connect(right, 1);
    this.localWet = ctx.createGain(); this.localWet.gain.value = this.isVocalCutActive ? 1 : 0;
    left.connect(this.localWet); right.connect(this.localWet);
    const mix = ctx.createGain(); this.localDry.connect(mix); this.localWet.connect(mix);
    mix.connect(ctx.destination);
    this.localPitch = null;
    audio.playbackRate = Math.pow(2, this.currentPitch / 12);
    await audio.play();
  }

  stopLocalAudio() {
    if (!this.localAudio) return;
    this.localAudio.pause();
    this.localAudio.removeAttribute('src');
    this.localAudio.load();
    this.localAudio = null;
    if (this.localObjectUrl) {
      URL.revokeObjectURL(this.localObjectUrl);
      this.localObjectUrl = null;
    }
    this.localSource?.disconnect(); this.localSource = null;
    this.localPitch?.dispose(); this.localPitch = null;
    this.localDry = this.localWet = null;
  }

  private initContext() {
    if (!this.audioCtx) {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioCtx = new AudioCtxClass();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  // ==========================================
  // 1. Live Video Audio Hook & DSP Processing
  // ==========================================

  /**
   * Capture and hook into the live audio of the current playing YouTube tab
   */
  async captureVideoAudio(): Promise<{ success: boolean; message: string }> {
    try {
      // In iframes, getDisplayMedia is disallowed by browser security policies
      const inIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (inIframe) {
        return {
          success: false,
          message: 'การแชร์เสียงสดจากแท็บไม่รองรับในกรอบ iframe แนะนำให้กดเปิด "จอฉายแยก (Extend Screen)" เพื่อเปิดแท็บเต็มจอ',
        };
      }

      const ctx = this.initContext();
      if (Tone.getContext().state === 'suspended') {
        await Tone.start();
      }

      if (this.isVideoHooked && this.videoStream) {
        return { success: true, message: 'เชื่อมต่อเสียงวิดีโอสดเรียบร้อยแล้ว' };
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        return {
          success: false,
          message: 'เบราว์เซอร์นี้ไม่รองรับ getDisplayMedia กรุณาใช้ Google Chrome หรือ Edge',
        };
      }

      // Prompt user to select current tab to capture video audio
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        systemAudio: 'include',
      } as any);

      const audioTracks = stream.getAudioTracks();
      if (!audioTracks || audioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        return {
          success: false,
          message: 'ไม่พบสัญญาณเสียง กรุณาทำเครื่องหมาย "แชร์เสียง (Share audio)" เมื่อเลือกแท็บ',
        };
      }

      this.videoStream = stream;
      audioTracks[0].onended = () => {
        this.stopVideoAudio();
      };

      // Set up DSP Audio Graph
      this.videoSource = ctx.createMediaStreamSource(stream);
      this.videoInputGain = ctx.createGain();
      this.videoInputGain.gain.setValueAtTime(1.0, ctx.currentTime);
      this.videoSource.connect(this.videoInputGain);

      // --- Path A: Dry Signal ---
      this.dryGain = ctx.createGain();
      this.dryGain.gain.setValueAtTime(this.isVocalCutActive ? 0 : 1.0, ctx.currentTime);
      this.videoInputGain.connect(this.dryGain);

      // --- Path B: Mid-Side Vocal Cut ---
      const splitter = ctx.createChannelSplitter(2);
      this.videoInputGain.connect(splitter);

      const inverter = ctx.createGain();
      inverter.gain.setValueAtTime(-1.0, ctx.currentTime);
      splitter.connect(inverter, 1);

      const sideGain = ctx.createGain();
      sideGain.gain.setValueAtTime(1.0, ctx.currentTime);
      splitter.connect(sideGain, 0);
      inverter.connect(sideGain);

      const vocalNotch = ctx.createBiquadFilter();
      vocalNotch.type = 'peaking';
      vocalNotch.frequency.setValueAtTime(1500, ctx.currentTime);
      vocalNotch.Q.setValueAtTime(1.5, ctx.currentTime);
      vocalNotch.gain.setValueAtTime(-20, ctx.currentTime);
      sideGain.connect(vocalNotch);

      const bassRestorer = ctx.createBiquadFilter();
      bassRestorer.type = 'lowpass';
      bassRestorer.frequency.setValueAtTime(150, ctx.currentTime);
      bassRestorer.Q.setValueAtTime(0.9, ctx.currentTime);
      this.videoInputGain.connect(bassRestorer);

      const airRestorer = ctx.createBiquadFilter();
      airRestorer.type = 'highpass';
      airRestorer.frequency.setValueAtTime(6500, ctx.currentTime);
      airRestorer.Q.setValueAtTime(0.7, ctx.currentTime);
      this.videoInputGain.connect(airRestorer);

      this.vocalCutBus = ctx.createGain();
      this.vocalCutBus.gain.setValueAtTime(1.2, ctx.currentTime);
      vocalNotch.connect(this.vocalCutBus);
      bassRestorer.connect(this.vocalCutBus);
      airRestorer.connect(this.vocalCutBus);

      this.wetGain = ctx.createGain();
      this.wetGain.gain.setValueAtTime(this.isVocalCutActive ? 1.0 : 0, ctx.currentTime);
      this.vocalCutBus.connect(this.wetGain);

      // Pitch Shifter
      const pitchInputGain = ctx.createGain();
      this.dryGain.connect(pitchInputGain);
      this.wetGain.connect(pitchInputGain);

      if (!this.pitchShiftNode) {
        this.pitchShiftNode = new Tone.PitchShift({
          pitch: this.currentPitch,
          windowSize: 0.1,
          delayTime: 0,
          feedback: 0,
        });
      } else {
        this.pitchShiftNode.pitch = this.currentPitch;
      }

      this.videoMasterGain = ctx.createGain();
      this.videoMasterGain.gain.setValueAtTime(1.0, ctx.currentTime);

      Tone.connect(pitchInputGain as any, this.pitchShiftNode);
      Tone.connect(this.pitchShiftNode, this.videoMasterGain as any);
      this.videoMasterGain.connect(ctx.destination);

      this.isVideoHooked = true;
      return {
        success: true,
        message: 'เชื่อมต่อสัญญาณเสียงสำเร็จ พร้อมตัดเสียงร้องและปรับคีย์',
      };
    } catch (err: any) {
      console.warn('captureVideoAudio error:', err);
      const str = String(err?.message || err);
      if (str.includes('Failed to execute') || str.includes('disallowed') || str.includes('Permission')) {
        return {
          success: false,
          message: 'เบราว์เซอร์จำกัดการแชร์เสียงในหน้านี้ แนะนำเปิด "จอฉายแยก (Extend Screen)" เพื่อใช้งานเต็มประสิทธิภาพ',
        };
      }
      return {
        success: false,
        message: 'ไม่ได้เปิดแชร์เสียง กรุณาลองใหม่อีกครั้ง',
      };
    }
  }

  stopVideoAudio() {
    if (this.videoStream) {
      this.videoStream.getTracks().forEach((t) => t.stop());
      this.videoStream = null;
    }
    if (this.videoSource) {
      this.videoSource.disconnect();
      this.videoSource = null;
    }
    this.isVideoHooked = false;
  }

  isVideoAudioActive(): boolean {
    return this.isVideoHooked && !!this.videoStream && this.videoStream.active;
  }

  /**
   * Set Vocal Cut State on the current video
   */
  setVocalCut(enabled: boolean) {
    this.isVocalCutActive = enabled;
    if (this.audioCtx && this.localDry && this.localWet) {
      this.localDry.gain.setTargetAtTime(enabled ? 0 : 1, this.audioCtx.currentTime, 0.02);
      this.localWet.gain.setTargetAtTime(enabled ? 1 : 0, this.audioCtx.currentTime, 0.02);
    }
    if (this.audioCtx && this.dryGain && this.wetGain) {
      const now = this.audioCtx.currentTime;
      if (enabled) {
        this.dryGain.gain.setValueAtTime(0, now);
        this.wetGain.gain.setValueAtTime(1.0, now);
      } else {
        this.dryGain.gain.setValueAtTime(1.0, now);
        this.wetGain.gain.setValueAtTime(0, now);
      }
    }
  }

  /**
   * Set Key / Pitch Shift (-4 to +4 semitones) in real time
   */
  setPitchShift(semitones: number) {
    this.currentPitch = semitones;
    if (this.localAudio) this.localAudio.playbackRate = Math.pow(2, semitones / 12);
    if (this.localPitch) this.localPitch.pitch = semitones;
    if (this.pitchShiftNode) {
      this.pitchShiftNode.pitch = semitones;
    }
    if (this.micPitchShift) {
      this.micPitchShift.pitch = semitones;
    }
  }

  getPitchShift(): number {
    return this.currentPitch;
  }

  getVocalCut(): boolean {
    return this.isVocalCutActive;
  }

  // ==========================================
  // 2. Microphone & Echo Effects
  // ==========================================
  async startMic(volume = 0.8, echoLevel = 0.3): Promise<boolean> {
    try {
      const ctx = this.initContext();
      if (Tone.getContext().state === 'suspended') {
        await Tone.start();
      }

      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      this.micSource = ctx.createMediaStreamSource(this.micStream);
      this.micGain = ctx.createGain();
      this.micGain.gain.setValueAtTime(volume, ctx.currentTime);

      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 256;

      // Real-time Tone PitchShift for microphone
      if (!this.micPitchShift) {
        this.micPitchShift = new Tone.PitchShift({
          pitch: this.currentPitch,
          windowSize: 0.1,
          delayTime: 0,
          feedback: 0,
        });
      } else {
        this.micPitchShift.pitch = this.currentPitch;
      }

      // Echo / Reverb simulation using DelayNode and Feedback
      this.delayNode = ctx.createDelay();
      this.delayNode.delayTime.setValueAtTime(0.18, ctx.currentTime);

      this.feedbackGain = ctx.createGain();
      this.feedbackGain.gain.setValueAtTime(echoLevel * 0.6, ctx.currentTime);

      // Routing: micSource -> micGain -> micPitchShift -> analyser -> destination
      this.micSource.connect(this.micGain);
      Tone.connect(this.micGain as any, this.micPitchShift);
      Tone.connect(this.micPitchShift, this.analyser as any);
      this.analyser.connect(ctx.destination);

      // Delay chain
      Tone.connect(this.micPitchShift, this.delayNode as any);
      this.delayNode.connect(this.feedbackGain);
      this.feedbackGain.connect(this.delayNode);
      this.delayNode.connect(ctx.destination);

      this.isMicActive = true;
      return true;
    } catch (err) {
      console.warn('Cannot access microphone:', err);
      return false;
    }
  }

  stopMic() {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micPitchShift) {
      try {
        this.micPitchShift.dispose();
      } catch (e) {}
      this.micPitchShift = null;
    }
    this.isMicActive = false;
  }

  setMicVolume(volume: number) {
    if (this.micGain && this.audioCtx) {
      this.micGain.gain.setValueAtTime(Math.max(0, Math.min(1, volume)), this.audioCtx.currentTime);
    }
  }

  setEchoLevel(echoLevel: number) {
    if (this.feedbackGain && this.audioCtx) {
      this.feedbackGain.gain.setValueAtTime(
        Math.max(0, Math.min(0.8, echoLevel * 0.7)),
        this.audioCtx.currentTime
      );
    }
  }

  getMicLevel(): number {
    if (!this.analyser || !this.isMicActive) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      sum += data[i];
    }
    return Math.min(100, Math.round((sum / data.length / 255) * 100));
  }

  // --- Synthesized Party Sound Effects (Web Audio Nodes) ---
  playSfx(type: 'applause' | 'cheer' | 'horn' | 'heart') {
    const ctx = this.initContext();
    const now = ctx.currentTime;

    if (type === 'horn') {
      // Classic DJ Air Horn sound
      const freqs = [311.13, 466.16]; // Eb4, Bb4
      freqs.forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.5);

        gain.gain.setValueAtTime(0.3, now);
        gain.gain.setValueAtTime(0.3, now + 0.15);
        gain.gain.setValueAtTime(0.01, now + 0.17);
        gain.gain.setValueAtTime(0.3, now + 0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.7);
      });
    } else if (type === 'applause') {
      // Pink/White noise burst simulating crowd clapping
      const bufferSize = ctx.sampleRate * 1.5;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.8));
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1000, now);
      filter.Q.setValueAtTime(0.8, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 1.5);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      noise.start(now);
    } else if (type === 'cheer') {
      // Cheerful chime / fanfare arpeggio
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0, now);
        gain.gain.setValueAtTime(0.25, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.6);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.6);
      });
    } else if (type === 'heart') {
      // Warm romantic sparkle sound
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.3);

      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    }
  }
}

export const audioEngine = new AudioEngine();
