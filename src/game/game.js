import Phaser from "phaser";
import Scene1 from "./scene/scene1";
import Scene2 from "./scene/scene2";
import Scene3 from "./scene/scene3_pong_v4_serve_rules";

// export const gameConfig = {
//   type: Phaser.AUTO,
//   // parent: document.getElementsByClassName('gameCanvas')[0],
//   parent: "gameCanvasDiv",
//   width: 800,
//   height: 600,
//   // canvas: document.getElementById('gameCanvas1'),
//   backgroundColor: "#282c34",
//   scale: {
//     mode: Phaser.Scale.FIT,
//     // autoCenter: Phaser.Scale.CENTER_BOTH
//   },
//   // physics: {
//   //   default: "arcade",
//   //   arcade: {
//   //     gravity: { y: 1 },
//   //   },
//   // },
//   physics: {
//     default: "matter",
//     matter: {
//       gravity: { y: 0.5 },
//       debug: false,
//       // enableSleeping: false,
//     },
//   },
//   scene: [Scene2],
// };

export const gameConfig = {
  type: Phaser.AUTO,
  parent: "gameCanvasDiv",
  width: 800,
  height: 600,
  // canvas: document.getElementById('gameCanvas1'),
  backgroundColor: "#282c34",
  scale: {
    mode: Phaser.Scale.FIT,
    // autoCenter: Phaser.Scale.CENTER_BOTH
  },
  physics: {
    default: "arcade",
    arcade: {
      gravity: { y: 0 },
      debug: false,
    },
  },
  scene: [Scene3],
};

export const globalVariables = {
  totalScore: 0,
  freq: 1000,
  damage: 10,
  distance: 400,
  speed: 1,
  bullet: "roseblue",
};
