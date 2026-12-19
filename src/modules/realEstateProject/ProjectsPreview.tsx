// "Preview as employee" for the WHOLE Projects section: the employee's own Projects screen - the project cards with their search,
// Focus filter and Compare button, and every project opened the way an employee opens it. Nothing is read from or saved to
// anyone's record.

import PreviewModal from '../../components/shared/PreviewModal';
import Projects from '../../components/learning/Projects';

export default function ProjectsPreview({ onClose }: { onClose: () => void }) {
  return (
    <PreviewModal wide title="Projects" onClose={onClose}>
      <div className="mx-auto max-w-6xl p-4 sm:p-6">
        <Projects preview />
      </div>
    </PreviewModal>
  );
}
