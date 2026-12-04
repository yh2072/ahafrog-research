/** Centered modal on an olive scrim. */
export interface DialogProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}
export declare function Dialog(props: DialogProps): JSX.Element;
