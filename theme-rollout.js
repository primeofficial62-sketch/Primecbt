(function () {
  'use strict';
  // Unified brand rollout for welcome, authentication, public and student routes.
  var PREVIEW_CLASS = 'prime-theme-preview';
  var STUDENT_PAGES = ['/admin/admin.html','/admin/content-studio.html','/auth.html','/login.html','/signup.html','/about','/about.html','/founder','/founder/micheal-aliu','/legal','/legal.html','/study-activity.html','/study-activity','/staff-dashboard.html','/staff-register.html','/staff-pending.html','/auth','/login','/signup','/','/index.html','/create-plan.html','/my-study-plan.html','/create-plan','/my-study-plan','/home.html','/practice.html','/practice-setup.html','/practice-history.html','/cbt.html','/online-exam-practice.html','/answer-review.html','/results.html','/question-map.html','/materials.html','/material-details.html','/materials-archive.html','/pdf-reader.html','/my-courses.html','/course-topics.html','/connect.html','/campus-community.html','/discussion.html','/leaderboard.html','/progress.html','/achievements.html','/profile.html','/profile-setup.html','/account.html','/settings.html','/notification.html','/ai-assistant.html','/ai-learning-tools.html','/lessons.html','/downloads.html','/funaab-cbt-practice.html','/funaab-study-materials.html','/funaab-past-questions.html','/home','/practice','/practice-setup','/practice-history','/materials','/material-details','/materials-archive','/pdf-reader','/my-courses','/course-topics','/connect','/campus-community','/discussion','/leaderboard','/progress','/achievements','/profile','/profile-setup','/account','/settings','/notification','/online-exam-practice','/answer-review','/results','/question-map','/ai-assistant','/ai-learning-tools','/lessons','/downloads','/funaab-cbt-practice','/funaab-study-materials','/funaab-past-questions'];
  var currentPath = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  if (STUDENT_PAGES.indexOf(currentPath) === -1) return;
  function syncThemeClass() {
    var isDark = document.documentElement.getAttribute('data-prime-theme') !== 'light';
    document.documentElement.classList.toggle(PREVIEW_CLASS, isDark);
  }
  syncThemeClass();
  window.addEventListener('prime:theme-change', syncThemeClass);
})();
