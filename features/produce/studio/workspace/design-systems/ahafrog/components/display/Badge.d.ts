/** Pastel status badge. */
export interface BadgeProps {
  tone?: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
  /** Leading status dot */
  dot?: boolean;
  children?: React.ReactNode;
}
export declare function Badge(props: BadgeProps): JSX.Element;
