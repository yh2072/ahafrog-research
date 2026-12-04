/** Segmented pill tabs on a cream track. */
export interface TabsProps {
  items: { id: string; label: string }[];
  activeId?: string;
  onChange?: (id: string) => void;
}
export declare function Tabs(props: TabsProps): JSX.Element;
