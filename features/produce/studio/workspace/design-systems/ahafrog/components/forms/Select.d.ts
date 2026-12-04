/** Pill select built on a native <select>. */
export interface SelectProps {
  label?: string;
  hint?: string;
  error?: string;
  size?: 'sm' | 'md' | 'lg';
  options: { value: string; label: string }[];
  value?: string;
  onChange?: (e: any) => void;
  disabled?: boolean;
}
export declare function Select(props: SelectProps): JSX.Element;
