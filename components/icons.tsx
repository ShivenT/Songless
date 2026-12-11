type P = { size?: number };
const s = (size = 22) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

export const Menu = ({ size }: P) => (<svg {...s(size)}><path d="M5 7h14M5 12h14M5 17h14" /></svg>);
export const Help = ({ size }: P) => (<svg {...s(size)}><path d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4.5" /><circle cx="12" cy="18.5" r=".6" fill="currentColor" /></svg>);
export const Calendar = ({ size }: P) => (<svg {...s(size)}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>);
export const Infinity = ({ size }: P) => (<svg {...s(size)}><path d="M12 12c-2-2.7-3.6-4-5.5-4a4 4 0 0 0 0 8c1.9 0 3.5-1.3 5.5-4Zm0 0c2 2.7 3.6 4 5.5 4a4 4 0 0 0 0-8c-1.9 0-3.5 1.3-5.5 4Z" /></svg>);
export const User = ({ size }: P) => (<svg {...s(size)}><circle cx="12" cy="8.5" r="3.5" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></svg>);
export const Search = ({ size = 20 }: P) => (<svg {...s(size)} strokeWidth={2.4}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>);
export const Close = ({ size = 18 }: P) => (<svg {...s(size)}><path d="M6 6l12 12M18 6 6 18" /></svg>);
export const Chart = ({ size }: P) => (<svg {...s(size)}><path d="M5 20V10M12 20V4M19 20v-7" /></svg>);
export const Play = ({ size = 26 }: P) => (<svg width={size} height={size} viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" fill="currentColor" /></svg>);
export const Stop = ({ size = 22 }: P) => (<svg width={size} height={size} viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /></svg>);
