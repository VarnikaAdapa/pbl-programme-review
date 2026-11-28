import type { AttentionItem } from '../../../shared/types';
import { HELP } from '../lib/help';
import Help from './Help';

interface Props {
  items: AttentionItem[];
  onOpenArea: (district: string, block?: string) => void;
}

/** Rule-written sentences. Area names are buttons that drill down. */
export default function AttentionBox({ items, onOpenArea }: Props) {
  return (
    <section className="attention">
      <h3>
        What needs attention <Help text={HELP.attention} />
      </h3>
      <ul>
        {items.map((item, i) => (
          <li key={i} className={`attention-${item.kind}`}>
            {item.segments.map((seg, j) =>
              seg.link ? (
                <button key={j} type="button" className="inline-link" onClick={() => onOpenArea(seg.link!.district, seg.link!.block)}>
                  {seg.text}
                </button>
              ) : (
                <span key={j}>{seg.text}</span>
              ),
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
