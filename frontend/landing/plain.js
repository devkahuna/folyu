// main.js never arrived, or stopped halfway. A page that waits for it would be mostly empty, so this shows the one
// people without scripts get: it turns the <noscript> in the head into what it holds.
const plain = document.getElementById('plain');
if (!document.documentElement.classList.contains('ran')) plain.outerHTML = plain.textContent;
