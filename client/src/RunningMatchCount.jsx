import ReviewText from './ReviewText';
import { useLang } from './useLang';

export default function RunningMatchCount({ preview }) {
  const { lang } = useLang();
  const number = new Intl.NumberFormat(lang);
  const shown = Boolean(preview?.ready);
  const likely = number.format(preview?.likely.size ?? 0);
  const possible = number.format(preview?.possible ?? 0);

  return (
    <>
      <div className="running-match-count" hidden={!shown}>
        <ReviewText as="strong" reviewKey="matchPreviewTitle" />
        <dl>
          <ReviewText as="dt" reviewKey="matchPreviewLikely" />
          <dd>{likely}</dd>
          <ReviewText as="dt" reviewKey="matchPreviewPossible" />
          <dd>{possible}</dd>
        </dl>
        <ReviewText as="p" reviewKey="matchPreviewHint" />
      </div>
      <div className="sr-only" role="status" aria-atomic="true">
        {shown && <ReviewText reviewKey="matchPreviewAnnouncement" values={{ likely, possible }} />}
      </div>
    </>
  );
}
