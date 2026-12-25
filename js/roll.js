// Which way round a limb lies about its own length, from one picture to the next. Worked out afresh for
// every picture (a fist closed on a handle, the front of a shin that hangs), it has two answers half a
// turn apart wherever the limb lines up with whatever says where its front is, and it changed from one to
// the other in a single step. So it goes from where it was, no faster than a limb rolls.
// handreach.js and ragdoll3.js. Cosmetic.

/**
 * `way` (a unit vector square to the unit vector `axis`) put no further than `most` radians round `axis` from
 * where it was. `was`: what this gave the last time ({ way, axis, by }), or nothing the first. Changes `way`;
 * gives what to pass the next time.
 */
export function rolled(THREE, was, way, axis, most) {
  let by = 0;
  if (was) {
    // Where it was, carried along with the limb.
    const from = was.way.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(was.axis, axis));
    from.addScaledVector(axis, -from.dot(axis)).normalize();
    by = Math.atan2(from.clone().cross(way).dot(axis), from.dot(way));
    if (Math.abs(by) > 2.6 && by * was.by < 0) by += Math.sign(was.by) * Math.PI * 2; // on round, not back
    if (Math.abs(by) > most) way.copy(from).applyAxisAngle(axis, (by = Math.sign(by) * most));
    if (most === 0) by = was.by; // (drawn again, at the same moment)
  }
  return { way: way.clone(), axis: axis.clone(), by };
}

/** What `rolled` gave, as a mirror that swaps left and right shows it. */
export function mirrored(was) {
  was.way.x *= -1;
  was.axis.x *= -1;
  was.by *= -1;
  return was;
}
