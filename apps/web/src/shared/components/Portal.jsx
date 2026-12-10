import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';

export default function Portal({ children, container: target }) {
  const [container] = useState(() => document.createElement('div'));

  useEffect(() => {
    container.setAttribute('data-portal-root', '');
    const attach = () => {
      const parent = target || document.fullscreenElement || document.body;
      if (container.parentNode !== parent) {
        parent.appendChild(container);
      }
    };
    attach();
    if (!target) {
      document.addEventListener('fullscreenchange', attach);
    }

    return () => {
      if (!target) {
        document.removeEventListener('fullscreenchange', attach);
      }
      // .remove() is idempotent and safe even if the node was moved by an
      // extension or already detached (strict-mode double-invocation, etc.).
      try {
        container.remove();
      } catch {
        // no-op
      }
    };
  }, [container, target]);

  return createPortal(children, container);
}