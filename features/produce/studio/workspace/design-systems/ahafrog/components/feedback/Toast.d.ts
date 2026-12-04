/** Floating notification card with tone icon. */
export interface ToastProps {
  tone?: 'success' | 'info' | 'warning' | 'danger';
  title: string;
  description?: string;
  onDismiss?: () => void;
}
export declare function Toast(props: ToastProps): JSX.Element;
