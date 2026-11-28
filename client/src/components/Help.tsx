// Small "?" that shows a definition on hover or keyboard focus.

export default function Help({ text }: { text: string }) {
  return (
    <span className="help" tabIndex={0} aria-label={text} onClick={(e) => e.stopPropagation()}>
      ?<span className="help-pop" role="tooltip">{text}</span>
    </span>
  );
}
