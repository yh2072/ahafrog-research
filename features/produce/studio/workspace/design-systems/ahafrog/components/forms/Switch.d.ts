/** Toggle switch with bouncy thumb. */
export interface SwitchProps {
  label?: string;
  checked?: boolean;
  onChange?: (e: any) => void;
  disabled?: boolean;
}
export declare function Switch(props: SwitchProps): JSX.Element;
