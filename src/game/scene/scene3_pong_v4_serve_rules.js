import Phaser from "phaser";
import { LEVELS } from "../../statics/levels";
import { eventEmitter } from "../../eventEmitter";

export default class PongScene extends Phaser.Scene {
  constructor() {
    super("startScene");
  }

  preload() {
    // 左边动态小猫
    this.load.spritesheet("mitaoCat", "assets/mitao_pong_spritesheet.png", {
      frameWidth: 96,
      frameHeight: 96,
      endFrame: 24,
    });

    // 右边静态图片球拍
    this.load.image("zhudouPaddle", "assets/zhudou.jpeg");
  }

  create() {
    const { width, height } = this.scale;

    // --------------------------
    // 几何背景：800x600 乒乓球台
    // --------------------------
    this.sideLaneW = 92;
    this.tableLeft = this.sideLaneW;
    this.tableRight = width - this.sideLaneW;
    this.tableWidth = this.tableRight - this.tableLeft;
    this.drawTableBackground();

    // 分数 + 状态提示
    this.scoreL = 0;
    this.scoreR = 0;
    this.scoreText = this.add
      .text(width / 2, 30, "0  :  0", {
        fontFamily: "monospace",
        fontSize: "28px",
        color: "#ffffff",
      })
      .setOrigin(0.5, 0.5)
      .setDepth(20);

    this.statusText = this.add
      .text(width / 2, 68, "↑/↓ 控制左边小猫；移动中击球可加速/削球；R 重新开始", {
        fontFamily: "monospace",
        fontSize: "16px",
        color: "#ffffff",
      })
      .setOrigin(0.5, 0.5)
      .setAlpha(0.9)
      .setDepth(20);

    // 左右出界计分，上下反弹
    this.physics.world.setBounds(0, 0, width, height);
    this.physics.world.setBoundsCollision(false, false, true, true);

    // --------------------------
    // 视觉层：轨迹 / 球拍 / 球
    // --------------------------
    this.trail = this.add.graphics().setDepth(8);
    this.trailPoints = [];

    const paddleW = 28;
    const paddleH = 106;

    // 左侧：透明碰撞盒 + 动态小猫
    this.paddleL = this.add.rectangle(48, height / 2, paddleW, paddleH, 0xffffff, 0.02).setDepth(10);
    this.physics.add.existing(this.paddleL, true);

    this.paddleLSprite = null;
    this.hasCatTexture = this.textures.exists("mitaoCat");
    if (this.hasCatTexture) {
      this.createCatAnimations();
      this.paddleLSprite = this.add
        .sprite(this.paddleL.x, this.paddleL.y, "mitaoCat", 0)
        .setOrigin(0.5, 0.5)
        .setScale(1.22)
        .setDepth(12);
      this.paddleLSprite.play("mitao-idle");
      this.paddleL.setVisible(false);
    } else {
      this.paddleL.setFillStyle(0xffffff, 1);
    }

    // 右侧：透明碰撞盒 + 静态图片球拍
    this.paddleR = this.add.rectangle(width - 48, height / 2, 22, 92, 0xffffff, 0.02).setDepth(10);
    this.physics.add.existing(this.paddleR, true);

    this.paddleRSprite = null;
    if (this.textures.exists("zhudouPaddle")) {
      this.paddleRSprite = this.add
        .image(this.paddleR.x, this.paddleR.y, "zhudouPaddle")
        .setOrigin(0.5, 0.5)
        .setDisplaySize(72, 96)
        .setDepth(12);
      this.paddleR.setVisible(false);
    } else {
      this.paddleR.setFillStyle(0xffffff, 1);
    }

    this.ballRadius = 10;
    this.ball = this.add.circle(width / 2, height / 2, this.ballRadius, 0xfafafa).setDepth(15);
    this.physics.add.existing(this.ball);
    this.ball.body.setAllowGravity(false);
    this.ball.body.setCollideWorldBounds(true, 1, 1, true);
    this.ball.body.setBounce(1, 1);
    this.ball.body.onWorldBounds = true;

    this.physics.world.on("worldbounds", this.onBallWorldBounds, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.physics.world.off("worldbounds", this.onBallWorldBounds, this);
    });

    this.physics.add.collider(this.ball, this.paddleL, this.onPaddleHit, null, this);
    this.physics.add.collider(this.ball, this.paddleR, this.onPaddleHit, null, this);

    // 输入
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keyR = this.input.keyboard.addKey("R");
    this.keySpace = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    // --------------------------
    // 球：速度 / 旋转 / 弧线参数
    // --------------------------
    this.serveBallSpeed = 500;
    this.minBallSpeed = 650;
    this.maxBallSpeed = 1250;
    this.maxBounceAngle = Phaser.Math.DegToRad(68);

    this.ballSpin = 0;
    this.spinGrip = 0.42;
    this.spinCarry = 0.58;
    this.spinMax = 980;
    this.spinDamping = 0.978;
    this.spinMagnus = 0.92;
    this.wallSpinLoss = 0.74;

    this.playerSpeed = 535;
    this.prevPaddleLY = this.paddleL.y;
    this.paddleLVy = 0;

    // --------------------------
    // AI：正常难度，不全接
    // --------------------------
    this.aiMaxSpeed = 285;
    this.aiAccel = 1050;
    this.aiDecel = 1550;
    this.aiDeadZone = 18;

    this.aiReactionMinMs = 280;
    this.aiReactionMaxMs = 420;
    this.aiThinkTimer = 0;
    this.aiNextThinkMs = Phaser.Math.Between(this.aiReactionMinMs, this.aiReactionMaxMs);

    this.aiAimErrorBase = 34;
    this.aiMistakeProb = 0.13;
    this.aiMistakeError = 115;
    this.aiTargetY = height / 2;
    this.aiVY = 0;

    // --------------------------
    // 胜利条件
    // --------------------------
    this.gameOver = false;
    this.winScore = 11;
    this.winLead = 2;
    this.rally = 0;

    // --------------------------
    // 发球规则：每边连续发 2 球；10:10 后每球换发
    // --------------------------
    this.serverSide = "L";
    this.pointsSinceServeSwitch = 0;
    this.waitingToServe = true;
    this.servePreparedMs = 0;
    this.aiServeAutoDelayMs = 950;
    this.aiServeMotionDir = Phaser.Math.Between(0, 1) === 0 ? -1 : 1;
    this.aiServeMotionTimer = 0;
    this.aiServeMotionSwitchMs = Phaser.Math.Between(180, 360);

    this.prepareServe(this.serverSide);
  }

  drawTableBackground() {
    const { width, height } = this.scale;
    const g = this.add.graphics().setDepth(0);

    // 整体背景
    g.fillStyle(0x17323a, 1);
    g.fillRect(0, 0, width, height);

    // 两侧“球拍活动区”
    g.fillStyle(0x203940, 1);
    g.fillRect(0, 0, this.sideLaneW, height);
    g.fillRect(width - this.sideLaneW, 0, this.sideLaneW, height);

    // 球台主体
    g.fillStyle(0x2f8f72, 1);
    g.fillRect(this.tableLeft, 0, this.tableWidth, height);

    // 台面轻微渐层块（简单几何做点层次）
    g.fillStyle(0xffffff, 0.03);
    g.fillRect(this.tableLeft + 8, 8, this.tableWidth - 16, height - 16);
    g.fillStyle(0x000000, 0.08);
    g.fillRect(this.tableLeft + 14, 14, this.tableWidth - 28, height - 28);

    // 台面外框
    g.lineStyle(4, 0xeef7f2, 0.95);
    g.strokeRect(this.tableLeft + 2, 2, this.tableWidth - 4, height - 4);

    // 中线
    g.lineStyle(3, 0xeef7f2, 0.95);
    g.lineBetween(width / 2, 0, width / 2, height);

    // 可选：像双打边线一样的内边线，让它更像“台面”
    g.lineStyle(2, 0xeef7f2, 0.4);
    g.strokeRect(this.tableLeft + 18, 18, this.tableWidth - 36, height - 36);

    // 中间球网
    const netX = width / 2;
    g.lineStyle(2, 0xdde7eb, 0.75);
    for (let y = 0; y < height; y += 14) {
      g.lineBetween(netX, y + 2, netX, y + 9);
    }

    // 网柱
    g.lineStyle(4, 0xc8d3d8, 0.85);
    g.lineBetween(netX, 0, netX, 18);
    g.lineBetween(netX, height - 18, netX, height);

    // 中间轻微高光
    g.fillStyle(0xffffff, 0.025);
    g.fillRect(width / 2 - 20, 0, 40, height);
  }

  createCatAnimations() {
    if (!this.anims.exists("mitao-idle")) {
      this.anims.create({
        key: "mitao-idle",
        frames: this.anims.generateFrameNumbers("mitaoCat", { start: 0, end: 8 }),
        frameRate: 8,
        repeat: -1,
      });
    }

    if (!this.anims.exists("mitao-up")) {
      this.anims.create({
        key: "mitao-up",
        frames: this.anims.generateFrameNumbers("mitaoCat", { start: 9, end: 16 }),
        frameRate: 12,
        repeat: -1,
      });
    }

    if (!this.anims.exists("mitao-down")) {
      this.anims.create({
        key: "mitao-down",
        frames: this.anims.generateFrameNumbers("mitaoCat", { start: 17, end: 24 }),
        frameRate: 12,
        repeat: -1,
      });
    }
  }

  isDeuce() {
    return this.scoreL >= 10 && this.scoreR >= 10;
  }

  serveRotateEvery() {
    return this.isDeuce() ? 1 : 2;
  }

  switchServer() {
    this.serverSide = this.serverSide === "L" ? "R" : "L";
  }

  advanceServerAfterPoint() {
    this.pointsSinceServeSwitch += 1;

    if (this.pointsSinceServeSwitch >= this.serveRotateEvery()) {
      this.switchServer();
      this.pointsSinceServeSwitch = 0;
    }
  }

  updateServeStatus() {
    const serveIndex = this.pointsSinceServeSwitch + 1;
    const serveTotal = this.serveRotateEvery();
    const serveRule = this.isDeuce() ? "10:10 后每球换发" : `第 ${serveIndex}/${serveTotal} 次发球`;

    if (this.serverSide === "L") {
      this.statusText
        .setText(`你发球｜${serveRule}｜球贴着小猫，按住 ↑/↓ 挥拍，按 Space 发球`)
        .setAlpha(0.95);
    } else {
      this.statusText
        .setText(`AI 发球｜${serveRule}｜球贴着右侧角色，Space 可跳过等待`)
        .setAlpha(0.95);
    }
  }

  getPaddleBySide(side) {
    return side === "L" ? this.paddleL : this.paddleR;
  }

  positionBallForServe() {
    const { height } = this.scale;
    const paddle = this.getPaddleBySide(this.serverSide);
    const dir = this.serverSide === "L" ? 1 : -1;
    const paddleHalfW = (paddle.width || 22) / 2;

    this.ball.x = paddle.x + dir * (paddleHalfW + this.ballRadius + 7);
    this.ball.y = Phaser.Math.Clamp(paddle.y, this.ballRadius + 4, height - this.ballRadius - 4);
    this.ball.body.setVelocity(0, 0);
  }

  prepareServe(side) {
    const { height } = this.scale;

    this.serverSide = side;
    this.waitingToServe = true;
    this.servePreparedMs = 0;
    this.rally = 0;
    this.ballSpin = 0;
    this.trailPoints = [];
    this.trail.clear();

    this.ball.body.setVelocity(0, 0);

    this.aiThinkTimer = 0;
    this.aiNextThinkMs = Phaser.Math.Between(this.aiReactionMinMs, this.aiReactionMaxMs);
    this.aiTargetY = height / 2;

    this.aiServeAutoDelayMs = Phaser.Math.Between(850, 1350);
    this.aiServeMotionDir = Phaser.Math.Between(0, 1) === 0 ? -1 : 1;
    this.aiServeMotionTimer = 0;
    this.aiServeMotionSwitchMs = Phaser.Math.Between(180, 360);

    this.updateServeStatus();
    this.positionBallForServe();
  }

  performServe(side) {
    if (!this.waitingToServe || this.serverSide !== side) return;

    const paddle = this.getPaddleBySide(side);
    const isLeftServe = side === "L";
    const dir = isLeftServe ? 1 : -1;
    const paddleVy = isLeftServe ? this.paddleLVy : this.aiVY;

    // 发球的核心：角色纵向挥拍越明显，力度和旋转越强。
    // 向上挥：球更容易向上走，并带一个方向的旋转；向下挥反之。
    const swing = Phaser.Math.Clamp(Math.abs(paddleVy) / this.playerSpeed, 0, 1.45);
    const controlledSwing = Phaser.Math.Clamp(paddleVy / this.playerSpeed, -1.25, 1.25);

    const basePower = this.serveBallSpeed + 35;
    const swingPower = isLeftServe ? 125 * swing : 80 * swing;
    const jitterPower = Phaser.Math.Between(-12, 24);
    const power = Phaser.Math.Clamp(
      basePower + swingPower + jitterPower,
      this.minBallSpeed * 0.86,
      this.maxBallSpeed * (isLeftServe ? 0.86 : 0.78)
    );

    const actionAngle = controlledSwing * 0.36;
    const angleJitter = Phaser.Math.FloatBetween(-0.075, 0.075);
    const angle = Phaser.Math.Clamp(
      actionAngle + angleJitter,
      -this.maxBounceAngle * 0.72,
      this.maxBounceAngle * 0.72
    );

    const spinNoise = isLeftServe ? Phaser.Math.FloatBetween(-55, 55) : Phaser.Math.FloatBetween(-95, 95);
    this.ballSpin = Phaser.Math.Clamp(
      paddleVy * (isLeftServe ? 0.96 : 0.78) + spinNoise,
      -this.spinMax * 0.92,
      this.spinMax * 0.92
    );

    this.positionBallForServe();
    this.waitingToServe = false;
    this.statusText
      .setText("回合中｜移动中击球可加速/削球；R 重新开始")
      .setAlpha(0.82);

    this.ball.body.setVelocity(dir * Math.cos(angle) * power, Math.sin(angle) * power);

    const paddleHalfW = (paddle.width || 22) / 2;
    this.ball.x = paddle.x + dir * (paddleHalfW + this.ballRadius + 9);
    this.spawnHitFeedback(this.ball.x, this.ball.y, isLeftServe);
  }

  updateAIServe(delta) {
    const { height } = this.scale;
    const dt = delta / 1000;

    this.aiServeMotionTimer += delta;
    if (this.aiServeMotionTimer >= this.aiServeMotionSwitchMs) {
      this.aiServeMotionTimer = 0;
      // AI 发球前做一个简化的“挥拍”动作，不要一直机械匀速。
      if (Math.random() < 0.72) this.aiServeMotionDir *= -1;
      else this.aiServeMotionDir = Phaser.Math.Between(0, 1) === 0 ? -1 : 1;
      this.aiServeMotionSwitchMs = Phaser.Math.Between(170, 340);
    }

    const desiredVY = this.aiServeMotionDir * this.aiMaxSpeed * 0.78;
    this.aiVY = this.moveToward(this.aiVY, desiredVY, this.aiAccel * dt);

    const halfH = (this.paddleR.height || 92) / 2;
    let y = this.paddleR.y + this.aiVY * dt;
    y = Phaser.Math.Clamp(y, halfH, height - halfH);

    if ((y <= halfH && this.aiVY < 0) || (y >= height - halfH && this.aiVY > 0)) {
      this.aiServeMotionDir *= -1;
      this.aiVY = 0;
    }

    this.paddleR.y = y;
    this.paddleR.body.updateFromGameObject();

    if (this.paddleRSprite) {
      this.paddleRSprite.x = this.paddleR.x;
      this.paddleRSprite.y = this.paddleR.y;
    }

    if (
      this.servePreparedMs >= this.aiServeAutoDelayMs ||
      (this.servePreparedMs > 220 && Phaser.Input.Keyboard.JustDown(this.keySpace))
    ) {
      this.performServe("R");
    }
  }

  handlePoint(pointWinner) {
    if (pointWinner === "L") this.scoreL += 1;
    else this.scoreR += 1;

    this.updateScore();

    if (this.scoreL === 1) {
      this.scene.pause("startScene");
      eventEmitter.emit("photo");
    }

    const winner = this.checkWin();
    if (winner) {
      this.endGame(winner);
      return;
    }

    this.advanceServerAfterPoint();
    this.prepareServe(this.serverSide);
  }

  predictBallYAtX(targetX) {
    const { height } = this.scale;
    const body = this.ball.body;

    const x0 = this.ball.x;
    const y0 = this.ball.y;
    const vx = body.velocity.x;
    const vy = body.velocity.y;

    if (Math.abs(vx) < 1e-3) return y0;

    const t = (targetX - x0) / vx;
    if (t <= 0) return y0;

    const yRaw = y0 + vy * t;
    const top = this.ballRadius;
    const bottom = height - this.ballRadius;
    const range = bottom - top;

    let m = (yRaw - top) % (2 * range);
    if (m < 0) m += 2 * range;
    return m <= range ? top + m : bottom - (m - range);
  }

  timeToX(targetX) {
    const vx = this.ball.body.velocity.x;
    if (Math.abs(vx) < 1e-3) return Number.POSITIVE_INFINITY;
    return (targetX - this.ball.x) / vx;
  }

  moveToward(current, target, maxDelta) {
    if (Math.abs(target - current) <= maxDelta) return target;
    return current + Math.sign(target - current) * maxDelta;
  }

  setPlayerAnimation(intent) {
    if (!this.paddleLSprite) return;

    let key = "mitao-idle";
    if (intent < 0) key = "mitao-up";
    if (intent > 0) key = "mitao-down";

    const current = this.paddleLSprite.anims.currentAnim;
    if (!current || current.key !== key) {
      this.paddleLSprite.play(key, true);
    }
  }

  onPaddleHit(ballGO, paddleGO) {
    const body = ballGO.body;
    const isLeftPaddle = paddleGO === this.paddleL;
    const dir = isLeftPaddle ? 1 : -1;

    const paddleHalfH = (paddleGO.height || 106) / 2;
    const dist = ballGO.y - paddleGO.y;
    const norm = Phaser.Math.Clamp(dist / paddleHalfH, -1, 1);

    const incomingSpeed = Math.max(this.minBallSpeed, Math.hypot(body.velocity.x, body.velocity.y));
    const paddleVy = isLeftPaddle ? this.paddleLVy : this.aiVY;

    const relativeTangential = paddleVy - body.velocity.y;
    this.ballSpin = Phaser.Math.Clamp(
      this.ballSpin * this.spinCarry + relativeTangential * this.spinGrip,
      -this.spinMax,
      this.spinMax
    );

    const contactAngle = norm * this.maxBounceAngle;
    const brushAngle = Phaser.Math.Clamp(paddleVy / 1050, -0.22, 0.22);
    const spinAngle = Phaser.Math.Clamp(this.ballSpin / this.spinMax, -0.18, 0.18);
    const outAngle = Phaser.Math.Clamp(
      contactAngle + brushAngle + spinAngle,
      -this.maxBounceAngle,
      this.maxBounceAngle
    );

    this.rally += 1;

    const swing = Phaser.Math.Clamp(Math.abs(paddleVy) / this.playerSpeed, 0, 1.35);
    const centerQuality = Phaser.Math.Clamp(1 - Math.abs(norm) * 0.55, 0.42, 1.0);
    const edgePenalty = Phaser.Math.Linear(1.0, 0.82, Math.abs(norm));
    const brushSign = Math.abs(norm) < 0.10 ? 0.35 : Math.sign(paddleVy * norm || 0);
    const activeBrush = Math.max(0, brushSign);
    const cutBrush = Math.max(0, -brushSign);
    const cleanDriveGain = 0.032 * centerQuality;
    const swingGain = isLeftPaddle ? 0.19 * swing * activeBrush * centerQuality : 0.025 * swing;
    const cutLoss = isLeftPaddle ? 0.115 * swing * cutBrush : 0.0;
    const rallyGain = Phaser.Math.Clamp((this.rally - 1) * 0.004, 0, 0.055);

    let outSpeed;
    if (isLeftPaddle) {
      const speedMul = 1.0 + cleanDriveGain + swingGain + rallyGain - cutLoss;
      outSpeed = Phaser.Math.Clamp(
        incomingSpeed * speedMul * edgePenalty,
        this.minBallSpeed * 0.88,
        this.maxBallSpeed
      );
    } else {
      const spinTrouble = Phaser.Math.Clamp(Math.abs(this.ballSpin) / this.spinMax, 0, 1);
      const aiQuality = Phaser.Math.Clamp(edgePenalty - 0.10 * spinTrouble, 0.70, 1.0);
      const aiMul = (0.985 + cleanDriveGain * 0.45 + rallyGain * 0.25) * aiQuality;
      outSpeed = Phaser.Math.Clamp(
        incomingSpeed * aiMul,
        this.minBallSpeed * 0.82,
        this.maxBallSpeed * 0.88
      );

      if (Math.abs(norm) > 0.70 || spinTrouble > 0.55) {
        this.ballSpin += Phaser.Math.Between(-130, 130);
      }
    }

    const newVx = dir * Math.cos(outAngle) * outSpeed;
    const newVy = Math.sin(outAngle) * outSpeed;

    body.setVelocity(newVx, newVy);

    const paddleHalfW = (paddleGO.width || 16) / 2;
    if (isLeftPaddle) {
      ballGO.x = paddleGO.x + paddleHalfW + this.ballRadius + 2;
    } else {
      ballGO.x = paddleGO.x - paddleHalfW - this.ballRadius - 2;
    }

    this.spawnHitFeedback(ballGO.x, ballGO.y, isLeftPaddle);
  }

  onBallWorldBounds(body, up, down, left, right) {
    if (!this.ball || body.gameObject !== this.ball) return;

    if (up || down) {
      this.ballSpin *= this.wallSpinLoss;
      body.velocity.x *= 0.997;
      body.velocity.y *= 0.995;
    }
  }

  spawnHitFeedback(x, y, isLeftPaddle) {
    const dir = isLeftPaddle ? 1 : -1;
    const spinLevel = Phaser.Math.Clamp(Math.floor(Math.abs(this.ballSpin) / 180), 1, 5);

    for (let i = 0; i < spinLevel; i += 1) {
      const line = this.add
        .line(
          x,
          y,
          0,
          0,
          dir * Phaser.Math.Between(12, 28),
          Phaser.Math.Between(-15, 15),
          0xffffff,
          0.45
        )
        .setLineWidth(1)
        .setDepth(16);

      this.tweens.add({
        targets: line,
        alpha: 0,
        x: x + dir * Phaser.Math.Between(8, 18),
        y: y + Phaser.Math.Between(-10, 10),
        duration: 130,
        ease: "Quad.easeOut",
        onComplete: () => line.destroy(),
      });
    }

    this.cameras.main.shake(34, 0.0016);
  }

  updateBallTrail() {
    this.trailPoints.push({ x: this.ball.x, y: this.ball.y });
    if (this.trailPoints.length > 20) this.trailPoints.shift();

    this.trail.clear();

    for (let i = 1; i < this.trailPoints.length; i += 1) {
      const p0 = this.trailPoints[i - 1];
      const p1 = this.trailPoints[i];
      const alpha = (i / this.trailPoints.length) * 0.22;
      this.trail.lineStyle(2, 0xffffff, alpha);
      this.trail.lineBetween(p0.x, p0.y, p1.x, p1.y);
    }
  }

  updateAI(delta) {
    const { height } = this.scale;
    const dt = delta / 1000;
    const ballBody = this.ball.body;
    const movingToAI = ballBody.velocity.x > 0;

    this.aiThinkTimer += delta;
    if (this.aiThinkTimer >= this.aiNextThinkMs) {
      this.aiThinkTimer = 0;
      this.aiNextThinkMs = Phaser.Math.Between(this.aiReactionMinMs, this.aiReactionMaxMs);

      if (movingToAI) {
        const paddleX = this.paddleR.x - (this.paddleR.width || 16) / 2 - this.ballRadius - 2;
        const predictedY = this.predictBallYAtX(paddleX);
        const timeToImpact = this.timeToX(paddleX);

        const speed = Math.hypot(ballBody.velocity.x, ballBody.velocity.y);
        const speedFactor = Phaser.Math.Clamp((speed - this.minBallSpeed) / (this.maxBallSpeed - this.minBallSpeed), 0, 1);
        const spinFactor = Phaser.Math.Clamp(Math.abs(this.ballSpin) / this.spinMax, 0, 1);
        const lateFactor = timeToImpact < 0.38 ? 1 : 0;

        const errRange = this.aiAimErrorBase + 34 * speedFactor + 46 * spinFactor + 28 * lateFactor;
        let err = (
          Phaser.Math.FloatBetween(-errRange, errRange) +
          Phaser.Math.FloatBetween(-errRange, errRange)
        ) * 0.5;

        const mistakeP = this.aiMistakeProb + 0.10 * speedFactor + 0.10 * spinFactor + 0.08 * lateFactor;
        if (Math.random() < mistakeP) {
          err += Phaser.Math.Between(-this.aiMistakeError, this.aiMistakeError);
        }

        this.aiTargetY = Phaser.Math.Clamp(
          predictedY + err,
          (this.paddleR.height || 100) / 2,
          height - (this.paddleR.height || 100) / 2
        );
      } else {
        this.aiTargetY = height / 2 + Math.sin(this.time.now / 650) * 20;
      }
    }

    const dy = this.aiTargetY - this.paddleR.y;
    const desiredVY =
      Math.abs(dy) > this.aiDeadZone
        ? Phaser.Math.Clamp(dy * 5.8, -this.aiMaxSpeed, this.aiMaxSpeed)
        : 0;

    const accel = Math.abs(desiredVY) > Math.abs(this.aiVY) ? this.aiAccel : this.aiDecel;
    this.aiVY = this.moveToward(this.aiVY, desiredVY, accel * dt);

    const halfH = (this.paddleR.height || 100) / 2;
    let y = this.paddleR.y + this.aiVY * dt;
    y = Phaser.Math.Clamp(y, halfH, height - halfH);

    if ((y <= halfH && this.aiVY < 0) || (y >= height - halfH && this.aiVY > 0)) {
      this.aiVY = 0;
    }

    this.paddleR.y = y;
    this.paddleR.body.updateFromGameObject();

    if (this.paddleRSprite) {
      this.paddleRSprite.x = this.paddleR.x;
      this.paddleRSprite.y = this.paddleR.y;
    }
  }

  applySpinPhysics(delta) {
    const { height } = this.scale;
    const dt = delta / 1000;
    const body = this.ball.body;
    const speed = Math.hypot(body.velocity.x, body.velocity.y);

    if (speed <= 0.001) return;

    const vxNorm = body.velocity.x / speed;
    const magnusAY = this.ballSpin * this.spinMagnus * vxNorm;
    body.velocity.y += magnusAY * dt;

    this.ballSpin *= Math.pow(this.spinDamping, delta / 16.6667);
    if (Math.abs(this.ballSpin) < 0.05) this.ballSpin = 0;

    const newSpeed = Math.hypot(body.velocity.x, body.velocity.y);
    if (newSpeed > this.maxBallSpeed) {
      const scale = this.maxBallSpeed / newSpeed;
      body.velocity.x *= scale;
      body.velocity.y *= scale;
    } else if (newSpeed < this.minBallSpeed * 0.82) {
      const scale = (this.minBallSpeed * 0.82) / Math.max(newSpeed, 1);
      body.velocity.x *= scale;
      body.velocity.y *= scale;
    }

    if (this.ball.y < this.ballRadius + 2 || this.ball.y > height - this.ballRadius - 2) {
      this.ballSpin *= 0.94;
    }
  }

  checkWin() {
    const a = this.scoreL;
    const b = this.scoreR;
    const maxScore = Math.max(a, b);
    const lead = Math.abs(a - b);

    if (maxScore >= this.winScore && lead >= this.winLead) {
      return a > b ? "LEFT" : "RIGHT";
    }
    return null;
  }

  endGame(winner) {
    this.gameOver = true;
    this.waitingToServe = false;
    this.ball.body.setVelocity(0, 0);
    this.ballSpin = 0;
    this.trailPoints = [];

    if (winner === "LEFT") {
      eventEmitter.emit("victory");
    } else {
      eventEmitter.emit("fail");
    }
    const msg = winner === "LEFT" ? "你赢了！" : "AI 赢了！";
    this.statusText.setText(`${msg}  按 R 重新开始`).setAlpha(1.0);
    this.setPlayerAnimation(0);
  }

  restartGame() {
    this.scoreL = 0;
    this.scoreR = 0;
    this.updateScore();
    this.gameOver = false;
    this.serverSide = "L";
    this.pointsSinceServeSwitch = 0;
    this.prepareServe(this.serverSide);
  }

  update(_, delta) {
    const { width, height } = this.scale;
    const dt = delta / 1000;

    if (this.gameOver) {
      if (Phaser.Input.Keyboard.JustDown(this.keyR)) this.restartGame();
      return;
    }

    // --------------------------
    // 玩家移动 + 速度估计 + 小猫动画
    // 发球等待阶段也允许移动，因为发球力度/旋转要吃这个动作。
    // --------------------------
    let intent = 0;
    if (this.cursors.up.isDown) intent -= 1;
    if (this.cursors.down.isDown) intent += 1;

    let newY = this.paddleL.y + intent * this.playerSpeed * dt;
    const halfH = (this.paddleL.height || 106) / 2;
    newY = Phaser.Math.Clamp(newY, halfH, height - halfH);

    this.paddleLVy = dt > 0 ? (newY - this.prevPaddleLY) / dt : 0;
    this.prevPaddleLY = newY;

    this.paddleL.y = newY;
    this.paddleL.body.updateFromGameObject();

    if (this.paddleLSprite) {
      this.paddleLSprite.x = this.paddleL.x;
      this.paddleLSprite.y = this.paddleL.y;
    }

    this.setPlayerAnimation(intent);

    // --------------------------
    // 发球等待：球贴着发球方角色；Space/AI 动作决定发球。
    // --------------------------
    if (this.waitingToServe) {
      this.servePreparedMs += delta;

      if (this.serverSide === "R") {
        this.updateAIServe(delta);
      }

      if (this.waitingToServe) {
        this.positionBallForServe();

        if (this.serverSide === "L" && Phaser.Input.Keyboard.JustDown(this.keySpace)) {
          this.performServe("L");
        }
      }

      return;
    }

    // --------------------------
    // 回合中：AI + 旋转弧线 + 轨迹
    // --------------------------
    this.updateAI(delta);
    this.applySpinPhysics(delta);
    this.updateBallTrail();

    // --------------------------
    // 出界得分
    // --------------------------
    if (this.ball.x < -this.ballRadius - 5) {
      this.handlePoint("R");
    } else if (this.ball.x > width + this.ballRadius + 5) {
      this.handlePoint("L");
    }
  }

  updateScore() {
    this.scoreText.setText(`${this.scoreL}  :  ${this.scoreR}`);
  }
}
