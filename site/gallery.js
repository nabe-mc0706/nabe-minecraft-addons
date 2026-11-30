const viewer = document.querySelector('[data-gallery]');
if (viewer) {
  const image = viewer.querySelector('.stage-photo img');
  const label = viewer.querySelector('.shot-label');
  const choices = viewer.querySelectorAll('button[data-image]');
  for (const button of choices) {
    button.addEventListener('click', () => {
      image.src = button.dataset.image;
      image.alt = button.dataset.alt;
      label.textContent = button.dataset.caption;
      for (const option of choices) option.setAttribute('aria-pressed', String(option === button));
    });
  }
}
