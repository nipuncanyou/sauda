/** Two line weights on a 24 px grid, square ends. */
const Icon = ({ heavy, light }: { heavy: string; light?: string }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" aria-hidden="true">
    <path d={heavy} strokeWidth="2" />{light && <path d={light} strokeWidth="1" />}
  </svg>
);
export const MenuIcon = () => <Icon heavy="M4 6H20M4 18H20" light="M4 12H20" />;
export const CloseIcon = () => <Icon heavy="M5 5L19 19M19 5L5 19" />;
