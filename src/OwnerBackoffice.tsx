import { useState } from "react";
import BackofficeStorage from "./BackofficeStorage";
import RouteInventory from "./RouteInventory";
import { Icon } from "./icons";
import BrandMark from "./BrandMark";

type Section = "storage" | "routes";

export default function OwnerBackoffice() {
  const [section, setSection] = useState<Section>("storage");

  return (
    <div className="adm">
      <header className="adm-top">
        <a className="adm-brand" href="/" aria-label="กลับหน้าคลังเอกสาร">
          <BrandMark className="adm-mark" />
          <span>Backupmilky</span>
          <span className="adm-tag">ผู้ดูแลระบบ</span>
        </a>
        <div className="adm-top-right">
          <span className="adm-access">สิทธิ์เจ้าของเท่านั้น</span>
          <a className="adm-btn" href="/">
            <Icon name="all" size={15} />กลับหน้าคลัง
          </a>
        </div>
      </header>

      <main className="adm-main">
        <div className="adm-intro">
          <h1>ระบบหลังบ้าน</h1>
          <p>สถานะพื้นที่จัดเก็บ ฐานข้อมูล และลิงก์ทั้งหมดของ Backupmilky</p>
        </div>

        <nav className="adm-tabs" aria-label="เมนูหลังบ้าน">
          <button type="button" className={section === "storage" ? "adm-tab is-active" : "adm-tab"} aria-current={section === "storage" ? "page" : undefined} onClick={() => setSection("storage")}>
            <strong>พื้นที่จัดเก็บและฐานข้อมูล</strong>
            <small>ไฟล์ B2 และทะเบียน D1</small>
          </button>
          <button type="button" className={section === "routes" ? "adm-tab is-active" : "adm-tab"} aria-current={section === "routes" ? "page" : undefined} onClick={() => setSection("routes")}>
            <strong>ทะเบียนลิงก์เว็บไซต์</strong>
            <small>หน้าและ API ที่เว็บเรียกใช้</small>
          </button>
        </nav>

        {section === "storage" ? <BackofficeStorage /> : <RouteInventory />}

        <footer className="adm-foot">Backupmilky · ระบบส่วนตัว</footer>
      </main>
    </div>
  );
}
