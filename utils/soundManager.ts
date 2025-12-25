
type SoundType = 'draw' | 'discard' | 'action' | 'hu' | 'yellow' | 'deal';

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;

  constructor() {
    // 构造函数不创建 AudioContext，等待用户交互
  }

  /**
   * 必须由用户点击事件触发
   */
  public async unlock() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    console.log('Web Audio Context activated');
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  private playTone(freq: number, type: OscillatorType, duration: number, volume: number = 0.1) {
    if (this.isMuted || !this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  play(type: SoundType) {
    if (this.isMuted || !this.ctx) return;

    switch (type) {
      case 'draw':
        // 纸张或轻快摸牌声：高频短促
        this.playTone(800, 'sine', 0.1, 0.05);
        break;
      case 'discard':
        // 出牌声：低沉木头撞击声
        this.playTone(150, 'triangle', 0.2, 0.15);
        break;
      case 'action':
        // 提示音：中频上升
        this.playTone(400, 'sine', 0.1, 0.1);
        setTimeout(() => this.playTone(600, 'sine', 0.1, 0.1), 50);
        break;
      case 'hu':
        // 胡牌：大和弦
        [440, 554, 659, 880].forEach((f, i) => {
          setTimeout(() => this.playTone(f, 'sine', 0.5, 0.1), i * 100);
        });
        break;
      case 'yellow':
        // 黄庄：下行音
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.linearRampToValueAtTime(100, now + 0.5);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.5);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(now + 0.5);
        break;
      case 'deal':
        // 洗牌/发牌：一串快速滴答声
        for (let i = 0; i < 5; i++) {
          setTimeout(() => this.playTone(1000 + i * 100, 'sine', 0.05, 0.02), i * 50);
        }
        break;
    }
  }
}

export const soundManager = new SoundManager();
