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

const search = document.querySelector('.search input');
if (search) {
  const cards = Array.from(document.querySelectorAll('[data-search]'));
  const empty = document.querySelector('.no-match');
  const count = document.querySelector('.count');
  function filterCards() {
    const words = search.value.trim().normalize('NFKC').toLowerCase().split(/\s+/);
    let visible = 0;
    for (const card of cards) {
      const description = card.dataset.search.normalize('NFKC').toLowerCase();
      card.hidden = !words.every(word => description.includes(word));
      if (!card.hidden) visible++;
    }
    empty.hidden = visible !== 0;
    count.textContent = document.documentElement.dataset.audience === 'kids' ? visible + 'こ' : '全 ' + visible + ' 件';
  }
  search.addEventListener('input', filterCards);
  empty.querySelector('button').addEventListener('click', () => {
    search.value = '';
    filterCards();
    search.focus();
  });
}
