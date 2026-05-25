import { Image } from "antd";
import { useState } from "react";

export const ImageShow = () => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="modal-photo-container">
      <Image
        preview={{
          visible: false,
        }}
        width={200}
        src="assets/letter2025v.jpg"
        onClick={() => setVisible(true)}
      />
      <div
        style={{
          display: "none",
        }}
      >
        <Image.PreviewGroup
          preview={{
            visible,
            onVisibleChange: (vis) => setVisible(vis),
          }}
        >
          <Image src="assets/letter2026527.png" />
          <Image src="assets/danren2026527.png" />
          <Image src="assets/danren2026527_2.png" />
          <Image src="assets/danren2026527_3.png" />
          {/* <Image src="assets/piaoliang2024.png" /> */}
          <Image src="assets/hezhao2026527.png" />
        </Image.PreviewGroup>
      </div>
    </div>
  );
};
