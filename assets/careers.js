/* Exclusive accordion with animated expand/collapse (transitions.dev accordion).
   JS keeps every <details> natively open and drives the visual state through
   data-open + a 0fr↔1fr grid track (.careers-role-panel), so height animates
   without measuring. Without JS, details[name] keeps the native exclusive
   accordion behavior. */
(function () {
  var roles = document.querySelectorAll('.careers-roles .careers-role');
  if (!roles.length) return;

  function setOpen(details, open) {
    details.setAttribute('data-open', open ? 'true' : 'false');
    var summary = details.querySelector('summary');
    if (summary) summary.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  roles.forEach(function (details) {
    var summary = details.querySelector('summary');
    var body = details.querySelector('.careers-role-body');
    if (!summary || !body || body.parentElement !== details) return;

    var panel = document.createElement('div');
    panel.className = 'careers-role-panel';
    details.insertBefore(panel, body);
    panel.appendChild(body);

    var wasOpen = details.open;
    details.setAttribute('data-acc', '');
    /* details[name] exclusivity would auto-close the other always-open items;
       JS owns exclusivity from here. */
    details.removeAttribute('name');
    details.open = true;
    setOpen(details, wasOpen);

    summary.addEventListener('click', function (e) {
      e.preventDefault();
      var open = details.getAttribute('data-open') === 'true';
      setOpen(details, !open);
      if (!open) {
        roles.forEach(function (other) {
          if (other !== details && other.hasAttribute('data-acc')) setOpen(other, false);
        });
      }
    });
  });
})();
