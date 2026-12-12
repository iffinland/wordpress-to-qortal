import { ConfirmPublishDialog } from '../../components/ConfirmPublishDialog';
import type { useCatalogAdmin } from './useCatalogAdmin';

export function CatalogDialog(props: { admin: ReturnType<typeof useCatalogAdmin<any>>; name: string; onDone?: () => void }) {
  const { admin } = props;
  if (!admin.plan) return null;
  return (
    <ConfirmPublishDialog
      title={admin.plan.title}
      phase={admin.phase}
      statusMessage={admin.status}
      progress={admin.progress}
      onConfirm={() => { void admin.confirm(props.onDone); }}
      onCancel={admin.close}
      onClose={() => admin.leave(props.onDone)}
    >
      <ul>{admin.plan.summary.map((line) => <li key={line}>{line}</li>)}</ul>
      <p>Published by <strong>{props.name}</strong>. Network fee: {admin.fee}</p>
    </ConfirmPublishDialog>
  );
}
