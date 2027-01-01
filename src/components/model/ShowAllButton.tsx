interface ShowAllButtonProps {
  isOpen: boolean;
  onToggle: () => void;
  /** What the button says while the list is short, and while it is open. */
  openLabel: string;
  closeLabel: string;
}

/** Opens and closes the rest of a list in place. */
const ShowAllButton = ({ isOpen, onToggle, openLabel, closeLabel }: ShowAllButtonProps) => (
  <button
    type="button"
    aria-expanded={isOpen}
    onClick={onToggle}
    className="min-h-11 rounded-md text-label text-text-secondary underline decoration-track underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    {isOpen ? closeLabel : openLabel}
  </button>
);

export default ShowAllButton;
