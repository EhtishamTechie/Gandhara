import { useEffect, useState } from 'react';

/**
 * True once the element comes within `margin` of the screen, and stays
 * true. Heavy media below the fold waits for this, so it does not compete
 * with what the visitor is looking at. `ready`: the element is rendered.
 */
const useNearViewport = (ref, margin = '1200px', ready = true) => {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (near || !el || !ready) return undefined;
    if (!('IntersectionObserver' in window)) {
      setNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNear(true);
        observer.disconnect();
      }
    }, { rootMargin: `${margin} 0px` });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, margin, near, ready]);
  return near;
};

export default useNearViewport;
