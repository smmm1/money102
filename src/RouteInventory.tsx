import { useMemo, useState } from "react";
import { Icon as ArchiveIcon } from "./icons";

type InventoryRow = { path:string; title?:string; purpose:string; access:string; link?:string; note?:string; alias?:boolean; method?:string };
const pages: InventoryRow[] = [
  { path:"/", title:"คลังเอกสาร / ภาพรวม", purpose:"หน้าหลักสำหรับเข้าสู่ระบบ ดู ค้นหา อัปโหลด จัดหมวดหมู่ และจัดการเอกสาร", access:"ต้องเข้าสู่ระบบ", link:"/" },
  { path:"/intelligence", title:"เครื่องมือคลัง", purpose:"แดชบอร์ดกิจกรรม จัดการลิงก์รับไฟล์ และลิงก์แชร์ไฟล์", access:"ต้องเข้าสู่ระบบ", link:"/intelligence" },
  { path:"/assistant", title:"ผู้ช่วย AI", purpose:"ค้นหาและวิเคราะห์เอกสาร ดึงข้อมูล และจัดการความสัมพันธ์ของเอกสาร", access:"ต้องเข้าสู่ระบบ", link:"/assistant" },
  { path:"/backoffice", title:"ระบบหลังบ้าน", purpose:"ตรวจสอบพื้นที่ B2 ทะเบียน D1 และทะเบียนลิงก์เว็บไซต์", access:"เจ้าของระบบเท่านั้น", link:"/backoffice" },
  { path:"/share/:token", title:"หน้าเปิดไฟล์แชร์", purpose:"บุคคลภายนอกเปิดดูตัวอย่างหรือดาวน์โหลดไฟล์ตามสิทธิ์ของเจ้าของลิงก์", access:"สาธารณะเมื่อมี token จริง", note:"แทน :token ด้วย token จากลิงก์แชร์" },
  { path:"/request/:token", title:"หน้ารับไฟล์จากภายนอก", purpose:"ให้บุคคลภายนอกส่งไฟล์เข้าคลังผ่านคำขอรับไฟล์", access:"สาธารณะเมื่อมี token จริง", note:"แทน :token ด้วย token จากลิงก์รับไฟล์" },
  { path:"/?page=intelligence", title:"ทางลัดเครื่องมือคลัง", purpose:"เปิดเครื่องมือคลังผ่าน query parameter", access:"ต้องเข้าสู่ระบบ", link:"/?page=intelligence", alias:true },
  { path:"/?view=backoffice", title:"ทางลัดระบบหลังบ้าน", purpose:"เปิดระบบหลังบ้านผ่าน query parameter", access:"เจ้าของระบบเท่านั้น", link:"/?view=backoffice", alias:true },
];
const endpoints: Array<[string,string,string,string,string?]> = [
  ["GET","/health","ตรวจสอบสถานะ Worker API","สาธารณะ"],
  ["POST","/api/auth/signin","เข้าสู่ระบบและรับ session","สาธารณะ"],
  ["POST","/api/auth/signup","เส้นทางสมัครบัญชีที่ Worker ตรวจและควบคุมไว้","สาธารณะ / อาจถูกปิดตามนโยบาย"],
  ["GET","/api/auth/me","ตรวจสอบ session และข้อมูลบัญชีปัจจุบัน","ต้องมี session"],
  ["POST","/api/auth/logout","ออกจากระบบและยกเลิก session","ต้องมี session"],
  ["GET / POST","/api/documents","อ่านรายการเอกสารและอัปโหลดเอกสารใหม่","ต้องเข้าสู่ระบบ"],
  ["GET / PATCH / DELETE","/api/documents/:id","อ่าน แก้ไข หรือย้ายเอกสารไปถังขยะ","ต้องเข้าสู่ระบบ"],
  ["POST","/api/documents/:id/restore","กู้คืนเอกสารจากถังขยะ","ต้องเข้าสู่ระบบ"],
  ["GET","/api/documents/:id/content","อ่านเนื้อหาไฟล์เพื่อ preview หรือดาวน์โหลด","ต้องเข้าสู่ระบบ"],
  ["POST","/api/documents/:id/permanent","ลบเอกสารอย่างถาวร","ต้องเข้าสู่ระบบ"],
  ["GET / POST","/api/folders","อ่านและสร้างโฟลเดอร์","ต้องเข้าสู่ระบบ"],
  ["GET","/api/documents/stats","สถิติเอกสารและชนิดไฟล์","ต้องเข้าสู่ระบบ"],
  ["GET","/api/documents/storage","ข้อมูลพื้นที่จัดเก็บในหน้าคลัง","ต้องเข้าสู่ระบบ"],
  ["GET","/api/admin/storage","ภาพรวมพื้นที่ B2 และข้อมูลสรุป D1","เจ้าของระบบเท่านั้น"],
  ["GET","/api/admin/storage/objects","รายการ object/version ใน B2","เจ้าของระบบเท่านั้น"],
  ["GET","/api/admin/storage/documents","ทะเบียนเอกสารจาก D1","เจ้าของระบบเท่านั้น"],
  ["GET","/api/archive/search","ค้นหาเอกสารในเครื่องมือคลังและ AI","ต้องเข้าสู่ระบบ"],
  ["GET / POST","/api/archive/tags","อ่านและจัดการป้ายกำกับเอกสาร","ต้องเข้าสู่ระบบ"],
  ["POST","/api/archive/index/:id","หน้า AI เรียกใช้เพื่อจัดทำดัชนีเอกสาร แต่ยังไม่พบ handler ที่ตรงกันใน Worker source ที่ตรวจ","ต้องเข้าสู่ระบบ","ต้องตรวจสอบ: พบการเรียกจากหน้าเว็บ แต่ไม่พบ route handler ใน Worker ปัจจุบัน"],
  ["GET","/api/archive/activity","ประวัติกิจกรรมและแนวโน้มรายวัน","ต้องเข้าสู่ระบบ"],
  ["GET","/api/archive/analytics","ข้อมูลวิเคราะห์การใช้งานคลัง","ต้องเข้าสู่ระบบ"],
  ["GET / POST","/api/archive/upload-requests","อ่านและสร้างลิงก์รับไฟล์","ต้องเข้าสู่ระบบ"],
  ["PATCH / DELETE","/api/archive/upload-requests/:id","ปิด เปิด ต่ออายุ หรือลบลิงก์รับไฟล์","ต้องเข้าสู่ระบบ"],
  ["GET / POST","/api/archive/shares","อ่านและสร้างลิงก์แชร์","ต้องเข้าสู่ระบบ"],
  ["PATCH / DELETE","/api/archive/shares/:id","ปรับสิทธิ์ ปิด เปิด ต่ออายุ หรือลบลิงก์แชร์","ต้องเข้าสู่ระบบ"],
  ["GET","/api/public-shares/:token","ตรวจสอบสถานะลิงก์แชร์","สาธารณะโดยใช้ token"],
  ["POST","/api/public-shares/:token/unlock","ปลดล็อกลิงก์แชร์ด้วยรหัสผ่าน","สาธารณะโดยใช้ token"],
  ["GET","/api/public-shares/:token/content","ส่งไฟล์สำหรับ preview หรือ download ตามสิทธิ์","สาธารณะโดยใช้ token / อาจใช้รหัสผ่าน"],
  ["GET","/api/public-upload-requests/:token","ตรวจสอบสถานะลิงก์รับไฟล์","สาธารณะโดยใช้ token"],
  ["POST","/api/public-upload-requests/:token/upload","รับไฟล์จากบุคคลภายนอก","สาธารณะโดยใช้ token"],
  ["POST","/api/archive/ai/chat","ส่งข้อความสนทนากับ AI","ต้องเข้าสู่ระบบ"],
  ["GET","/api/archive/ai/status","ตรวจสถานะการจัดทำดัชนีเอกสาร","ต้องเข้าสู่ระบบ"],
  ["POST","/api/archive/ai/assistant","ถามผู้ช่วย AI ให้ค้นและตอบจากเอกสาร","ต้องเข้าสู่ระบบ"],
  ["POST","/api/archive/ai/extract","สั่งดึงข้อมูลจากเอกสาร","ต้องเข้าสู่ระบบ"],
  ["GET","/api/archive/ai/extractions","อ่านผลการดึงข้อมูล","ต้องเข้าสู่ระบบ"],
  ["POST","/api/archive/ai/compare","เปรียบเทียบข้อมูลจากเอกสารหลายรายการ","ต้องเข้าสู่ระบบ"],
  ["GET / POST","/api/archive/ai/relationships","อ่านและสร้างความสัมพันธ์ระหว่างเอกสาร","ต้องเข้าสู่ระบบ"],
  ["DELETE","/api/archive/ai/relationships/:id","ลบความสัมพันธ์ระหว่างเอกสาร","ต้องเข้าสู่ระบบ"],
];

export default function RouteInventory() {
  const [mode,setMode] = useState<"pages"|"api">("pages");
  const [query,setQuery] = useState("");
  const [copied,setCopied] = useState("");
  const origin = window.location.origin;
  const records = useMemo(() => {
    const source: InventoryRow[] = mode === "pages" ? pages : endpoints.map(([method,path,purpose,access,note])=>({method,path,purpose,access,note}));
    const q=query.trim().toLocaleLowerCase("th-TH");
    return source.filter(row=>[row.path,row.title||"",row.purpose,row.access,row.method||""].join(" ").toLocaleLowerCase("th-TH").includes(q));
  },[mode,query]);
  const copy = async (value:string) => { try { await navigator.clipboard.writeText(value); setCopied(value); } catch { setCopied(""); } };
  return <section className="route-inventory">
    <div className="route-inventory-hero"><div><span className="route-inventory-kicker">WEBSITE ROUTE REGISTER · SOURCE AUDIT</span><h2>ทะเบียนลิงก์เว็บไซต์</h2><p>รวมเส้นทางหน้าเว็บและ API พร้อมคำอธิบายและข้อกำหนดการเข้าถึง</p></div><div className="route-inventory-counts"><strong>{pages.length}</strong><span>หน้าเว็บ</span><i/><strong>{endpoints.length}</strong><span>กลุ่ม API</span></div></div>
    <div className="route-inventory-notice"><strong>หมายเหตุการตรวจสอบ</strong><span>รายการหน้าเว็บอ้างอิง route dispatcher ใน App.tsx และ API อ้างอิงเส้นทางที่กำหนดใน Worker ปัจจุบัน รายการนี้เป็นทะเบียนจาก source code ไม่ใช่ผลสแกนทุกลิงก์ภายนอกแบบสด URL ที่มี :token ต้องแทนด้วย token จริงก่อนเปิดใช้งาน</span></div>
    <div className="route-inventory-toolbar"><div className="route-inventory-switch"><button type="button" className={mode==="pages"?"is-active":""} onClick={()=>setMode("pages")}>หน้าเว็บ ({pages.length})</button><button type="button" className={mode==="api"?"is-active":""} onClick={()=>setMode("api")}>API ({endpoints.length})</button></div><label><span>ค้นหาลิงก์หรือหน้าที่</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ชื่อหน้า URL หรือคำอธิบาย…"/></label></div>
    <div className="route-inventory-list">{records.map((row,index)=><article className="route-inventory-row" key={row.path}><div className="route-inventory-index">{String(index+1).padStart(2,"0")}</div><div className="route-inventory-body"><div className="route-inventory-title">{mode==="pages"?(row.title||"หน้าเว็บ"):(row.method||"API")}<span className={"route-inventory-badge "+(mode==="pages"?(row.alias?"alias":"page"):"api")}>{mode==="pages"?(row.alias?"ALIAS":"PAGE"):"API"}</span></div><code>{row.path}</code><p>{row.purpose}</p><small>สิทธิ์การเข้าถึง: {row.access}</small>{row.note&&<small className="route-inventory-note">{row.note}</small>}</div><div className="route-inventory-actions">{mode==="pages"&&row.link&&<a href={row.link} target="_blank" rel="noreferrer"><ArchiveIcon name="arrow-up-right" size={14} /> เปิดหน้า</a>}<button type="button" onClick={()=>void copy(mode==="pages"?origin+row.path.replace(":token","{TOKEN}"):row.path)}>{copied===(mode==="pages"?origin+row.path.replace(":token","{TOKEN}"):row.path)?<>คัดลอกแล้ว <ArchiveIcon name="check" size={13} /></>:"คัดลอก"}</button></div></article>)}{!records.length&&<div className="route-inventory-empty">ไม่พบรายการที่ตรงกับคำค้น</div>}</div>
    <footer className="route-inventory-footer">ทะเบียนนี้ควรอัปเดตทุกครั้งที่เพิ่ม แก้ไข หรือลบ route และ endpoint · หน้าเว็บ {pages.length} รายการ · API {endpoints.length} กลุ่ม</footer>
  </section>;
}
