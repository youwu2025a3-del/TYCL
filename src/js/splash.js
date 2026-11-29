(function () {
  try {
    if (new URLSearchParams(location.search).get('super') === '1') {
      document.body.classList.add('super-splash');
    }
  } catch {
    // ignore
  }
})();
