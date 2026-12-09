import { Link } from 'react-router';
import { EmptyState } from '../components/ui';

export default function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      message="That page does not exist."
      action={
        <Link to="/" className="font-semibold text-orbit-600">
          Back to home
        </Link>
      }
    />
  );
}
