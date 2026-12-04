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

    // RotationHelper 클래스 내부에 추가
    rotateGraphAroundAxis(graph, axis, angleRad, pivot) {
        // 축 벡터 정규화
        const len = Math.hypot(axis.x, axis.y, axis.z);
        if (len === 0) return;
        const ux = axis.x / len;
        const uy = axis.y / len;
        const uz = axis.z / len;

        const cos = Math.cos(angleRad);
        const sin = Math.sin(angleRad);

        const rotatePoint = (p) => {
            // 피벗 기준 상대 좌표로 변환
            const x = p.x - pivot.x;
            const y = p.y - pivot.y;
            const z = p.z - pivot.z;

            const dot = ux * x + uy * y + uz * z;

            // 로드리게스 회전 공식 적용
            const rx = x * cos + (uy * z - uz * y) * sin + ux * dot * (1 - cos);
            const ry = y * cos + (uz * x - ux * z) * sin + uy * dot * (1 - cos);
            const rz = z * cos + (ux * y - uy * x) * sin + uz * dot * (1 - cos);

            p.x = rx + pivot.x;
            p.y = ry + pivot.y;
            p.z = rz + pivot.z;
        };

        graph.stitches?.forEach(rotatePoint);
        graph.vertices?.forEach(rotatePoint);
    }
}

window.RotationHelper = RotationHelper;