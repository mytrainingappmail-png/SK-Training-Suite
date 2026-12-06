// "Preview as employee" for a whole course, or for one chapter (module): the employee's own course screens - the chapters, the
// lessons, the reading pages, tests and locks - exactly as the employee meets them. Nothing is saved or recorded.

import { useState } from 'react';
import PreviewModal from '../../components/shared/PreviewModal';
import CoursePlayer from '../../components/learning/CoursePlayer';

export default function CoursePlayerPreview({ courseId, moduleId, lessonId, title, onClose }: {
  courseId: string;
  /** Open straight on this one lesson. */
  lessonId?: string;
  /** Open straight on this chapter's lessons (a chapter preview). */
  moduleId?: string;
  title?: string;
  onClose: () => void;
}) {
  const [unlockAll, setUnlockAll] = useState(false);
  return (
    <PreviewModal
      wide
      title={title ?? (lessonId ? 'Lesson' : moduleId ? 'Chapter' : 'Course')}
      onClose={onClose}
      extra={(
        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
          <input type="checkbox" checked={unlockAll} onChange={(e) => setUnlockAll(e.target.checked)} className="h-4 w-4" />
          Open everything (skip the “finish this first” locks)
        </label>
      )}
    >
      <CoursePlayer enrollmentId="" preview={{ courseId, startModuleId: moduleId, startLessonId: lessonId, unlockAll }} onBack={onClose} />
    </PreviewModal>
  );
}
