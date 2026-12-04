/**
 * White rounded card, optional gingham strip or illustration header.
 * @startingPoint section="Components" subtitle="Rounded card with gingham strip options" viewport="700x360"
 */
export interface CardProps {
  title?: string;
  subtitle?: string;
  /** Gingham accent strip along the top */
  pattern?: 'none' | 'gingham-pink' | 'gingham-mint' | 'gingham-sky' | 'gingham-butter';
  /** Image URL rendered full-bleed above the body */
  illustration?: string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export declare function Card(props: CardProps): JSX.Element;
