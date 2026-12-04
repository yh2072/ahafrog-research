/** Pill text input with label, hint and error states. */
export interface InputProps {
  label?: string;
  hint?: string;
  /** Error message; replaces hint and turns the border coral */
  error?: string;
  size?: 'sm' | 'md' | 'lg';
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  placeholder?: string;
  value?: string;
  onChange?: (e: any) => void;
  disabled?: boolean;
  type?: string;
}
export declare function Input(props: InputProps): JSX.Element;
