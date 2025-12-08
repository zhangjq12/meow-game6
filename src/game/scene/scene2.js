import Phaser from "phaser";
import { LEVELS } from "../../statics/levels";
import { eventEmitter } from "../../eventEmitter";

export default class MainScene extends Phaser.Scene {
  constructor() {
    super("startScene");
    this.currentLevelIndex = 0;
  }

  preload() {
    // 简单显示一个“加载中”文字，确认 preload 有在跑
    this.loadingText = this.add.text(300, 280, "Loading...", {
      fontFamily: "Arial",
      fontSize: 24,
      color: "#ffffff",
    });

    this.load.image("sky", "assets/blue.jpeg");
    this.load.image("slingshot", "assets/shot.png"); // 弹弓
    this.load.image("bullet", "assets/mitaostop/6.png"); // 子弹
    this.load.image("pig", "assets/zhudou.jpeg"); // 小猪

    // 2. 用 make.graphics 创建临时画布，不加到场景里
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0x8b5a2b, 1);
    g.fillRect(0, 0, 85, 20);
    g.generateTexture("block", 85, 20);

    g.fillStyle(0x8b5a2b, 1);
    g.fillRect(0, 0, 25, 80);
    g.generateTexture("blockVertical", 25, 80);

    // 可选：监听加载错误（方便你调试）
    this.load.on("loaderror", (file) => {
      console.error("加载失败：", file.key, file.src);
      this.loadingText.setText("Load error: " + file.src);
    });

    this.load.on("complete", () => {
      this.loadingText.destroy(); // 加载完删掉提示
    });
  }

  create() {
    this.slingshotPoint = { x: 150, y: 450 };

    this.blocks = [];
    this.pigs = [];

    this.bullets = []; // 预生成的子弹实体列表
    this.bulletsTotal = 0; // 本关总子弹数
    this.currentBulletIndex = 0; // 当前使用第几个子弹
    this.bullet = null; // 当前子弹引用

    this.isDragging = false;
    this.hasFired = false;
    this.bulletStopTime = 0;
    this.breakSpeedThreshold = 5;
    this.score = 0;

    this.add
      .image(this.game.config.width / 2, this.game.config.height / 2, "sky")
      .setScale(34);
    // 物理世界
    // this.matter.world.setBounds(0, 0, 800, 600);
    this.matter.world.update30Hz();

    const groundRect = this.add.rectangle(400, 580, 1000, 40, 0x444444);
    this.matter.add.gameObject(groundRect, { isStatic: true });
    groundRect.setData("type", "ground");

    // 弹弓图片
    this.slingshotImage = this.add.image(
      this.slingshotPoint.x,
      this.slingshotPoint.y + 70,
      "slingshot"
    );
    this.slingshotImage.setOrigin(0.5, 0.5);
    this.slingshotImage.setScale(0.02);

    // UI
    this.scoreText = this.add.text(16, 16, "Score: 0", {
      fontFamily: "Arial",
      fontSize: 24,
      color: "#ffffff",
    });
    this.ammoText = this.add.text(16, 48, "Bullets: 0", {
      fontFamily: "Arial",
      fontSize: 18,
      color: "#ffdd88",
    });
    this.levelText = this.add.text(16, 76, "Level: 1", {
      fontFamily: "Arial",
      fontSize: 18,
      color: "#88ddff",
    });
    this.add.text(16, 104, "鼠标拖拽子弹发射，子弹用完则本关结束", {
      fontFamily: "Arial",
      fontSize: 14,
      color: "#cccccc",
    });

    this.slingGraphics = this.add.graphics();

    // Phaser 3.60+ 新写法：直接返回的是 ParticleEmitter
    this.blockEmitter = this.add.particles(0, 0, "block", {
      speed: { min: -250, max: 250 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.4, end: 0 },
      lifespan: 600,
      gravityY: 400,
      emitting: false, // ✅ 新版本里用 emitting，代替 on:false
      // quantity 可以不写，在 emitParticleAt 时传
    });
    this.blockEmitter = this.add.particles(0, 0, "blockVertical", {
      speed: { min: -250, max: 250 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.4, end: 0 },
      lifespan: 600,
      gravityY: 400,
      emitting: false, // ✅ 新版本里用 emitting，代替 on:false
      // quantity 可以不写，在 emitParticleAt 时传
    });

    // 鼠标交互
    this.input.on("pointerdown", this.onPointerDown, this);
    this.input.on("pointermove", this.onPointerMove, this);
    this.input.on("pointerup", this.onPointerUp, this);

    // 碰撞事件
    this.matter.world.on("collisionstart", (evt) => {
      evt.pairs.forEach((pair) => {
        const goA = pair.bodyA.gameObject;
        const goB = pair.bodyB.gameObject;
        if (!goA || !goB) return;

        const tA = goA.getData("type");
        const tB = goB.getData("type");

        if (tA === "bullet" && tB === "pig") this.hitPig(goB);
        else if (tB === "bullet" && tA === "pig") this.hitPig(goA);

        if (tA === "pig" && tB === "ground") this.hitPig(goA);
        else if (tB === "pig" && tA === "ground") this.hitPig(goB);

        if (tA === "bullet" && tB === "block") this.maybeBreakBlock(goB, goA);
        else if (tB === "bullet" && tA === "block")
          this.maybeBreakBlock(goA, goB);
      });
    });

    // 载入第一关
    this.loadLevel(this.currentLevelIndex);
  }

  // ------- 关卡相关 -------
  loadLevel(idx) {
    // 清理旧关卡
    if (this.bullet) {
      this.tweens.killTweensOf(this.bullet);
      this.bullet.destroy?.(); // 如果是 MatterImage，destroy 一下更稳
      this.bullet = null;
    }
    this.blocks.forEach((b) => {
      this.tweens.killTweensOf(b);
      b.destroy();
    });
    this.pigs.forEach((p) => {
      this.tweens.killTweensOf(p);
      p.destroy();
    });
    this.blocks = [];
    this.pigs = [];

    // 清理旧子弹实体
    if (this.bullets && this.bullets.length > 0) {
      this.bullets.forEach((b) => {
        b && this.tweens.killTweensOf(b);
        b && b.destroy();
      });
    }
    this.bullets = [];
    this.bulletsTotal = 0;
    this.currentBulletIndex = 0;
    this.bulletStopTime = 0;
    this.hasFired = false;
    this.isDragging = false;

    const cfg = LEVELS[idx];
    this.bulletsTotal = cfg.bullets;
    this.levelText.setText("Level: " + (idx + 1));

    // 木板
    cfg.blocks.forEach((info) => {
      const block = this.matter.add.image(info.x, info.y, "block");
      block.setRectangle(85, 20);
      block.setBounce(0.1);
      block.setFriction(0.8);
      block.setData("type", "block");
      this.blocks.push(block);
    });

    cfg.blocksVertical.forEach((info) => {
      const block = this.matter.add.image(info.x, info.y, "blockVertical");
      block.setRectangle(25, 80);
      block.setBounce(0.1);
      block.setFriction(0.8);
      block.setData("type", "block");
      this.blocks.push(block);
    });

    // 小猪
    cfg.pigs.forEach((info) => {
      const pig = this.matter.add.image(info.x, info.y, "pig");
      const r = Math.max(pig.width * 0.2, pig.height * 0.2) / 2;
      pig.setCircle(r);
      pig.setScale(0.2);
      pig.setBounce(0.5);
      pig.setFriction(0.5);
      pig.setData("type", "pig");
      this.pigs.push(pig);
    });
    // ✅ 预先生成 N 个 bullet 实体
    for (let i = 0; i < this.bulletsTotal; i++) {
      const b = this.matter.add.image(
        this.slingshotPoint.x,
        this.slingshotPoint.y,
        "bullet"
      );
      b.setCircle(16);
      b.setScale(0.3);
      // const r = Math.max(b.width * 0.2, b.height * 0.2) / 2
      b.setOrigin(0.5);
      b.setBounce(0.4);
      b.setFrictionAir(0.01);
      b.setData("type", "bullet");
      b.setStatic(true);
      b.setVisible(false); // 先隐藏，什么时候轮到它，什么时候再 show
      this.bullets.push(b);
    }
    // 使用队列中的第一个 bullet
    this.useNextBulletFromPool();
    this.updateAmmoText();
  }

  nextLevel() {
    // this.currentLevelIndex = (this.currentLevelIndex + 1) % LEVELS.length;
    this.currentLevelIndex += 1;
    console.log(this.currentLevelIndex, LEVELS.length);
    if (this.currentLevelIndex === LEVELS.length) {
      eventEmitter.emit("victory");
      this.currentLevelIndex = 0;
    } else {
      this.loadLevel(this.currentLevelIndex);
    }
  }

  updateAmmoText() {
    const remain = this.bulletsTotal - this.currentBulletIndex;
    this.ammoText.setText("Bullets: " + remain);
  }

  // ------- bullet 队列逻辑 -------
  useNextBulletFromPool() {
    if (this.currentBulletIndex >= this.bulletsTotal) {
      this.bullet = null;
      return;
    }
    this.bullet = this.bullets[this.currentBulletIndex];
    this.bulletStopTime = 0;
    this.isDragging = false;
    this.hasFired = false;

    this.bullet.setStatic(true);
    this.bullet.setVisible(true);
    this.bullet.setPosition(this.slingshotPoint.x, this.slingshotPoint.y);
    this.bullet.setVelocity(0, 0);
    this.bullet.setAngularVelocity(0);
    this.bullet.setRotation(0);
  }

  finishCurrentBullet() {
    if (!this.bullet) return;

    // 当前 bullet 用完：按照你说的，直接 destroy 掉
    this.bullet.destroy();
    this.bullets[this.currentBulletIndex] = null;
    this.bullet = null;
    this.hasFired = false;
    this.isDragging = false;
    this.bulletStopTime = 0;

    this.currentBulletIndex++;
    this.updateAmmoText();

    // 还有剩余子弹，就使用下一发
    if (this.currentBulletIndex < this.bulletsTotal) {
      this.useNextBulletFromPool();
    } else {
      const alive = this.pigs.filter((p) => p.active);
      if (alive.length !== 0) {
        eventEmitter.emit("fail");
        this.currentLevelIndex = 0;
      }
      // 子弹用尽，啥也不做，你可以在这里加提示
    }
  }

  // ------- 碰撞处理 -------
  hitPig(pig) {
    if (!pig.active) return;
    pig.destroy();
    this.score += 100;
    this.scoreText.setText("Score: " + this.score);

    if (this.score === 100) {
      this.scene.pause("startScene");
      eventEmitter.emit("photo");
    }
    const alive = this.pigs.filter((p) => p.active);
    if (alive.length === 0) {
      this.time.delayedCall(800, () => this.nextLevel());
    }
  }

  maybeBreakBlock(block, bullet) {
    if (!block.active || !bullet.body) return;

    let speed = bullet.body.speed;

    if (speed >= this.breakSpeedThreshold) {
      const { x, y } = block;
      block.destroy();
      this.blockEmitter.emitParticleAt(x, y, 20);
    } else {
      const originalX = block.x;
      const originalY = block.y;
      if (!block.body) return;
      this.tweens.add({
        targets: block,
        x: originalX + (Math.random() < 0.5 ? -6 : 6),
        y: originalY - 3,
        yoyo: true,
        repeat: 3,
        duration: 50,
      });
    }
  }

  // ------- 鼠标交互 -------
  onPointerDown(pointer) {
    if (!this.bullet || this.hasFired) return;

    const dist = Phaser.Math.Distance.Between(
      pointer.x,
      pointer.y,
      this.bullet.x,
      this.bullet.y
    );
    if (dist <= 60) {
      this.isDragging = true;
    }
  }

  onPointerMove(pointer) {
    if (!this.isDragging || !this.bullet) return;

    const maxDistance = 140;
    const angle = Phaser.Math.Angle.Between(
      this.slingshotPoint.x,
      this.slingshotPoint.y,
      pointer.x,
      pointer.y
    );
    let distance = Phaser.Math.Distance.Between(
      this.slingshotPoint.x,
      this.slingshotPoint.y,
      pointer.x,
      pointer.y
    );
    distance = Math.min(distance, maxDistance);

    const x = this.slingshotPoint.x + Math.cos(angle) * distance;
    const y = this.slingshotPoint.y + Math.sin(angle) * distance;

    this.bullet.setStatic(true);
    this.bullet.setPosition(x, y);
  }

  onPointerUp(pointer) {
    if (!this.isDragging || !this.bullet) return;
    this.isDragging = false;

    // 计算“拉伸向量”，给子弹一个反向速度
    const dx = this.slingshotPoint.x - this.bullet.x;
    const dy = this.slingshotPoint.y - this.bullet.y;

    // 简单调个系数，越大飞得越远
    const forceFactor = 0.1;

    this.bullet.setStatic(false);
    this.bullet.setVelocity(dx * forceFactor, dy * forceFactor);
    this.hasFired = true;
  }

  // ------- 帧更新 -------
  update(time, delta) {
    // 橡皮筋
    this.slingGraphics.clear();
    if (this.bullet && (!this.hasFired || this.isDragging)) {
      this.slingGraphics.lineStyle(4, 0x996633, 1);
      this.slingGraphics.beginPath();
      this.slingGraphics.moveTo(this.slingshotPoint.x, this.slingshotPoint.y);
      this.slingGraphics.lineTo(this.bullet.x, this.bullet.y);
      this.slingGraphics.strokePath();
    }

    // 子弹生命周期
    if (this.bullet && this.hasFired && this.bullet.body) {
      let speed = this.bullet.body.speed;
      // if (!Number.isFinite(speed)) {
      //   // 彻底炸掉的子弹，直接回收并换下一发
      //   this.finishCurrentBullet();
      //   return;
      // }

      // 飞出屏幕
      if (
        // this.bullet.y > 650 ||
        this.bullet.x < -80 ||
        this.bullet.x > 880
      ) {
        this.finishCurrentBullet();
        return;
      }

      if (speed < 0.3) {
        this.bulletStopTime += delta;
      } else {
        this.bulletStopTime = 0;
      }

      if (this.bulletStopTime > 800) {
        this.finishCurrentBullet();
      }
    }
  }
}
