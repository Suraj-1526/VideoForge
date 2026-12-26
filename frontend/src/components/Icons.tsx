type IconProps = {className?: string};

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  viewBox: '0 0 24 24',
};

export function PlayIcon({className = 'w-5 h-5'}: IconProps) {
  return <svg className={className} viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>;
}

export function DownloadIcon({className = 'w-5 h-5'}: IconProps) {
  return <svg className={className} {...base}><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14"/></svg>;
}

export function TrashIcon({className = 'w-5 h-5'}: IconProps) {
  return <svg className={className} {...base}><path d="M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/></svg>;
}

export function CheckIcon({className = 'w-5 h-5'}: IconProps) {
  return <svg className={className} {...base}><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>;
}

export function LinkIcon({className = 'w-5 h-5'}: IconProps) {
  return <svg className={className} {...base}><path d="M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1"/></svg>;
}

export function Spinner({className = 'w-5 h-5'}: IconProps) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3"/>
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  );
}
