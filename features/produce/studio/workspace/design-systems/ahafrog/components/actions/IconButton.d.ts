/** Round icon-only button. */
export interface IconButtonProps {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  /** Accessible label (required) */
  label: string;
  disabled?: boolean;
  onClick?: () => void;
  /** The icon glyph */
  children?: React.ReactNode;
}
export declare function IconButton(props: IconButtonProps): JSX.Element;
