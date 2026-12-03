class RotationHelper {
    rotateGraphByVectors(
        graph,
        fromVector,
        toVector,
        pivot
    ) {
        const from = new THREE.Vector3(
                fromVector.x,
                fromVector.y,
                fromVector.z
            ).normalize();

        const to = new THREE.Vector3(
                toVector.x,
                toVector.y,
                toVector.z
            ).normalize();

        const quaternion = new THREE.Quaternion().setFromUnitVectors(
                    from, to
                );

        graph.stitches.forEach(
            stitch => {
                const position = new THREE.Vector3(
                        stitch.x - pivot.x,
                        stitch.y - pivot.y,
                        stitch.z - pivot.z
                    );

                position.applyQuaternion( quaternion );

                stitch.x = position.x + pivot.x;
                stitch.y = position.y + pivot.y;
                stitch.z = position.z + pivot.z;
            }
        );

        if ( graph.vertices ) {
            graph.vertices.forEach(
                vertex => {
                    const position = new THREE.Vector3(
                            vertex.x - pivot.x,
                            vertex.y - pivot.y,
                            vertex.z - pivot.z
                        );

                    position.applyQuaternion( quaternion );

                    vertex.x = position.x + pivot.x;
                    vertex.y = position.y + pivot.y;
                    vertex.z = position.z + pivot.z;
                }
            );
        }
    }
}

window.RotationHelper = RotationHelper;