//! Fixed-size response for a single destructive scan of the copied alpha plane.
//! [left, top, right (exclusive), bottom (exclusive), pivot x, ground y,
//!  main component area, foreground area, number of components, visible pixels].
const LIMIT: usize = 1024 * 1024;
type Metrics = [u32; 10];

fn scan(mask: &mut [u8], w: usize, h: usize, cut: u8) -> Option<Metrics> {
    if cut == 0 || w == 0 || h == 0 || w.checked_mul(h)? != mask.len() || mask.len() > LIMIT {
        return None;
    }
    let (mut left, mut top, mut right, mut bottom) = (w, h, 0, 0);
    let (mut visible, mut foreground) = (0, 0);
    for (i, v) in mask.iter().enumerate() {
        if *v == 0 {
            continue;
        }
        visible += 1;
        if *v >= cut {
            foreground += 1
        }
        let (x, y) = (i % w, i / w);
        left = left.min(x);
        top = top.min(y);
        right = right.max(x + 1);
        bottom = bottom.max(y + 1);
    }
    // A disconnected spark can be lower than the boots. It still needs space
    // in the output, but should not define the ground line.
    let (mut best, mut pivot, mut ground, mut components) = (0, 0, 0, 0);
    let mut queue = Vec::new();
    for i in 0..mask.len() {
        if mask[i] < cut {
            continue;
        }
        components += 1;
        queue.clear();
        queue.push(i);
        mask[i] = 0;
        let (mut head, mut floor, mut sum, mut count) = (0, 0, 0u64, 0u64);
        while head < queue.len() {
            let p = queue[head];
            head += 1;
            let (x, y) = (p % w, p / w);
            if y > floor {
                floor = y;
                sum = 0;
                count = 0
            }
            if y == floor {
                sum += x as u64;
                count += 1
            }
            let mut visit = |j: usize| {
                if mask[j] >= cut {
                    mask[j] = 0;
                    queue.push(j)
                }
            };
            if x > 0 {
                visit(p - 1)
            }
            if x + 1 < w {
                visit(p + 1)
            }
            if y > 0 {
                visit(p - w)
            }
            if y + 1 < h {
                visit(p + w)
            }
        }
        // Ties choose the component whose first pixel occurs first in scan order.
        if queue.len() > best {
            best = queue.len();
            pivot = ((sum + count / 2) / count) as usize;
            ground = floor + 1;
        }
    }
    if best == 0 {
        return None;
    }
    Some(
        [
            left, top, right, bottom, pivot, ground, best, foreground, components, visible,
        ]
        .map(|x| x as u32),
    )
}

#[cfg(target_arch = "wasm32")]
mod abi {
    use super::*;
    use std::cell::RefCell;
    thread_local! {
        static PIXELS:RefCell<Vec<u8>>=RefCell::new(vec![0;LIMIT]);
        static OUT:RefCell<Metrics>=const{RefCell::new([0;10])};
    }
    #[unsafe(no_mangle)]
    pub extern "C" fn pixels() -> *mut u8 {
        PIXELS.with_borrow_mut(|p| p.as_mut_ptr())
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn measure(w: usize, h: usize, cut: u32) -> *const u32 {
        if w == 0 || h == 0 || w > LIMIT / h || !(1..=255).contains(&cut) {
            return std::ptr::null();
        }
        let stats = PIXELS.with_borrow_mut(|p| scan(&mut p[..w * h], w, h, cut as u8));
        match stats {
            None => std::ptr::null(),
            Some(data) => OUT.with_borrow_mut(|out| {
                *out = data;
                out.as_ptr()
            }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn debris_survives_but_does_not_steer() {
        let mut m = [0, 0, 180, 0, 0, 0, 255, 255, 255, 0, 20, 0, 0, 0, 255];
        assert_eq!(
            scan(&mut m, 5, 3, 100),
            Some([0, 0, 5, 3, 2, 2, 4, 5, 2, 6])
        );
    }
    #[test]
    fn no_linear_wrap_or_diagonal() {
        let mut m = [0, 0, 255, 255, 0, 0, 0, 255, 0];
        assert_eq!(
            scan(&mut m, 3, 3, 255),
            Some([0, 0, 3, 3, 2, 1, 1, 3, 3, 3])
        );
    }
    #[test]
    fn invalid_sizes_and_empty_masks() {
        assert!(scan(&mut [255], usize::MAX, 5, 1).is_none());
        assert!(scan(&mut [255], 1, 1, 0).is_none());
        assert!(scan(&mut [4], 1, 1, 5).is_none());
        assert!(scan(&mut [], 0, 0, 5).is_none());
    }
    #[test]
    fn full_sized_island_is_iterative() {
        let mut m = vec![255; LIMIT];
        let a = scan(&mut m, 1024, 1024, 1).unwrap();
        assert_eq!(&a[4..7], &[512, 1024, LIMIT as u32]);
    }
}
