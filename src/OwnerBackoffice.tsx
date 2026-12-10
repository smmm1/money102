import BackofficeStorage from "./BackofficeStorage";

export default function OwnerBackoffice() {
  return <main className="admin-console">
    <header className="admin-console-header">
      <div className="admin-console-brand">
        <span className="admin-console-mark">BM</span>
        <div><strong>BACKUPMILKY</strong><small>PRIVATE SYSTEM ADMINISTRATION</small></div>
      </div>
      <span className="admin-console-access">OWNER ACCESS ONLY</span>
    </header>
    <section className="admin-console-intro">
      <div className="admin-console-kicker">INFRASTRUCTURE · STORAGE · DATABASE</div>
      <h1>System Intelligence</h1>
      <p>ข้อมูลภายในระบบจัดเก็บและฐานข้อมูล สำหรับเจ้าของเว็บไซต์เท่านั้น</p>
    </section>
    <BackofficeStorage />
    <footer className="admin-console-footer">BACKUPMILKY · ADMIN CONSOLE</footer>
  </main>;
}
