import { Modal } from '../ui/Modal';
import { TransactionForm } from './TransactionForm';
import type { Transaction } from '../../types';

export function TransactionModal({
  open,
  onClose,
  transaction,
  defaultDate,
}: {
  open: boolean;
  onClose: () => void;
  transaction?: Transaction | null;
  defaultDate?: string;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={transaction ? 'Edit Transaction' : 'Add Transaction'}
      description={
        transaction
          ? 'Update details below. All totals and insights recalculate immediately.'
          : 'Record an income or expense entry to keep your ledger accurate.'
      }
      size="lg"
    >
      <TransactionForm
        key={transaction?.id ?? `new-${open}`}
        initialTransaction={transaction}
        defaultDate={defaultDate}
        onSuccess={() => onClose()}
        onCancel={onClose}
      />
    </Modal>
  );
}
