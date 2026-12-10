export function KtavBrand({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`inline-flex items-center shrink-0 ${compact ? 'gap-1.5' : 'gap-2.5'}`} dir="ltr">
      <img
        src={`${import.meta.env.BASE_URL}brand/ktav-icon.png`}
        alt=""
        width={compact ? 24 : 44}
        height={compact ? 24 : 44}
        className="shrink-0"
      />
      <span className={`items-baseline gap-1.5 leading-none text-ink ${compact ? 'hidden sm:inline-flex text-sm' : 'inline-flex text-xl'}`}>
        <span className="font-bold tracking-tight">Ktav</span>
        <span dir="rtl" lang="he" className="font-bold" style={{ fontFamily: '"Frank Ruhl Libre", serif' }}>כתב</span>
      </span>
    </span>
  );
}
