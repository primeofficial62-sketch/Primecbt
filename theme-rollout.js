(function () {
  'use strict';
  var PREVIEW_CLASS = 'prime-theme-preview';
  var STUDENT_PAGES = ['/home.html','/practice.html','/practice-setup.html','/practice-history.html','/cbt.html','/online-exam-practice.html','/answer-review.html','/results.html','/question-map.html','/materials.html','/material-details.html','/materials-archive.html','/pdf-reader.html','/my-courses.html','/course-topics.html','/connect.html','/campus-community.html','/discussion.html','/leaderboard.html','/progress.html','/achievements.html','/profile.html','/profile-setup.html','/account.html','/settings.html','/notification.html','/ai-assistant.html','/ai-learning-tools.html','/lessons.html','/downloads.html','/funaab-cbt-practice.html','/funaab-study-materials.html','/funaab-past-questions.html','/home','/practice','/practice-setup','/practice-history','/materials','/material-details','/materials-archive','/pdf-reader','/my-courses','/course-topics','/connect','/campus-community','/discussion','/leaderboard','/progress','/achievements','/profile','/profile-setup','/account','/settings','/notification','/online-exam-practice','/answer-review','/results','/question-map','/ai-assistant','/ai-learning-tools','/lessons','/downloads','/funaab-cbt-practice','/funaab-study-materials','/funaab-past-questions'];
  var currentPath = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  var isStudentPage = STUDENT_PAGES.indexOf(currentPath) !== -1;
  if (!isStudentPage) return;
  // The dark black / burnt-orange palette is now the standard for every student account.
  // No remote rollout check, account allowlist, or delayed theme switch is required.
  document.documentElement.classList.add(PREVIEW_CLASS);
  document.documentElement.setAttribute('data-prime-theme', 'dark');
  try { localStorage.removeItem('prime-cbt-theme'); } catch (_) {}
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#000000');
  window.addEventListener('prime:theme-change', function () {
    document.documentElement.classList.add(PREVIEW_CLASS);
    document.documentElement.setAttribute('data-prime-theme', 'dark');
  });
})();
