/** Pastel content chip, optionally removable. */
export interface TagProps {
  color?: 'mint' | 'blush' | 'sky' | 'lilac' | 'cream' | 'peach';
  /** Shows an × button */
  onRemove?: () => void;
  children?: React.ReactNode;
}
export declare function Tag(props: TagProps): JSX.Element;
