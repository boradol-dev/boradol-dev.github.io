class StitchStuffingInflator {
    constructor() {
        this.maxIterations = 240;
        this.pressureRampIterations = 30;
        this.convergenceIterations = 10;
        this.pressureRate = 0.018;
        this.surfacePressureRate = 0.006;
        this.springStiffness = 0.04;
        this.springRestLengthRatio = 1.08;
        this.springStepLimitRatio = 0.04;
        this.constraintIterations = 8;
        this.bendingStiffness = 0.015;
        this.poleBendingMultiplier = 3;
        this.minimumStitchDistance = 15;
        this.maximumStitchDistance = 20;

        // FCLS 접힘 설정
        this.flatClosureDistance = 15; // 2
        this.flatClosureStiffness = 0.9;
        this.flatClosureIterations = 4;

        this.lastIterations = 0;
        this.lastMaxMovement = 0;
        this.converged = false;
    }

    build(mesh) {
        if (
            !mesh ||
            !Array.isArray(mesh.vertices) ||
            !Array.isArray(mesh.triangles)
        ) {
            throw new Error(
                "Stuffing inflation requires mesh vertices and triangles"
            );
        }

        if (mesh.triangles.length === 0) {
            throw new Error(
                "Stuffing inflation requires a non-empty surface mesh"
            );
        }

        const vertexIndexById = new Map();
        mesh.vertices.forEach((vertex, index) => {
            if (vertexIndexById.has(vertex.id)) {
                throw new Error(
                    `Duplicate mesh vertex id '${vertex.id}'`
                );
            }

            vertexIndexById.set(vertex.id, index);
        });

        const triangles = mesh.triangles.map(triangle => {
            if (!Array.isArray(triangle) || triangle.length !== 3) {
                throw new Error(
                    "Stuffing inflation requires triangular faces"
                );
            }

            const indices = triangle.map(id => vertexIndexById.get(id));
            if (
                indices.some(index => index === undefined) ||
                new Set(indices).size !== 3
            ) {
                throw new Error(
                    "Mesh contains a face with invalid vertex references"
                );
            }

            return indices;
        });

        const orientedTriangles =
            this.orientTriangles(mesh.vertices, triangles);
        if (mesh.openSurface) {
            mesh.triangles = orientedTriangles.map(
                triangle =>
                    triangle.map(index => mesh.vertices[index].id)
            );
            return mesh;
        }

        const edges =
            this.createEdges(mesh.vertices, orientedTriangles);
        const stitchConnections =
            this.createStitchConnectionEdges(
                mesh,
                vertexIndexById,
                mesh.vertices
            );
        const vertexWeights =
            this.createVertexWeights(mesh, vertexIndexById);
        const boundedStitchConnections =
            stitchConnections.filter(
                edge =>
                    vertexWeights[edge.a] + vertexWeights[edge.b] > 0
            );
        const poleVertices =
            this.createPoleVertexMap(mesh, vertexIndexById);
        const vertexScales =
            this.calculateVertexScales(mesh.vertices.length, edges);
        const cheekPressureWeights =
            this.createCheekPressureWeights(
                mesh,
                vertexIndexById,
                vertexScales
            );
        const vertexNeighbors =
            this.createVertexNeighbors(mesh.vertices.length, edges);
        let stableIterations = 0;
        const averageEdgeLength =
            vertexScales.reduce((sum, length) => sum + length, 0) /
            Math.max(vertexScales.length, 1);
        const convergenceThreshold =
            Math.max(averageEdgeLength, 1) * 0.005;
        this.lastIterations = 0;
        this.lastMaxMovement = 0;
        this.converged = false;

        for (let iteration = 0; iteration < this.maxIterations; iteration++) {
            const previousPositions =
                mesh.vertices.map(
                    vertex => ({
                        x: vertex.x,
                        y: vertex.y,
                        z: vertex.z
                    })
                );
            const pressureLevel =
                Math.min(
                    1,
                    (iteration + 1) / this.pressureRampIterations
                );

            this.applyStuffingPressure(
                mesh,
                orientedTriangles,
                vertexIndexById,
                vertexScales,
                vertexWeights,
                cheekPressureWeights,
                pressureLevel
            );

            this.solveEdgeSprings(
                mesh.vertices,
                edges,
                vertexWeights,
                vertexScales
            );

            this.solveEdgeBounds(
                mesh.vertices,
                boundedStitchConnections,
                vertexWeights,
                this.constraintIterations
            );

            this.applyBending(
                mesh.vertices,
                vertexNeighbors,
                vertexWeights,
                poleVertices
            );

            this.solveEdgeBounds(
                mesh.vertices,
                boundedStitchConnections,
                vertexWeights,
                this.constraintIterations
            );

            this.solveFlatClosures(
                mesh,
                vertexIndexById,
                vertexWeights
            );

            const maxMovement =
                this.calculateMaxMovement(
                    mesh.vertices,
                    previousPositions
                );
            this.lastIterations = iteration + 1;
            this.lastMaxMovement = maxMovement;

            if (
                iteration + 1 >= this.pressureRampIterations &&
                maxMovement <= convergenceThreshold
            ) {
                stableIterations++;
                if (stableIterations >= this.convergenceIterations) {
                    this.converged = true;
                    break;
                }
            } else {
                stableIterations = 0;
            }
        }

        this.solveEdgeBounds(
            mesh.vertices,
            boundedStitchConnections,
            vertexWeights,
            this.constraintIterations * 64
        );

        this.solveFlatClosures(
            mesh,
            vertexIndexById,
            vertexWeights
        );

        // 일반 거리 제약과 FCLS 제약을 번갈아 보정
        for (let i = 0; i < 100; i++) {

            this.solveFlatClosures(
                mesh,
                vertexIndexById,
                vertexWeights
            );

            this.solveEdgeBounds(
                mesh.vertices,
                boundedStitchConnections,
                vertexWeights,
                this.constraintIterations
            );
        }

        this.validateEdgeBounds(mesh.vertices, boundedStitchConnections);

        mesh.triangles = orientedTriangles.map(
            triangle =>
                triangle.map(index => mesh.vertices[index].id)
        );
        this.syncGraphPositions(mesh);

        return mesh;
    }

    orientTriangles(vertices, triangles) {
        const edgeFaces = new Map();

        triangles.forEach((triangle, faceIndex) => {
            for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++) {
                const from = triangle[edgeIndex];
                const to = triangle[(edgeIndex + 1) % 3];
                const low = Math.min(from, to);
                const high = Math.max(from, to);
                const key = `${low}:${high}`;

                if (!edgeFaces.has(key)) {
                    edgeFaces.set(key, []);
                }

                edgeFaces.get(key).push({
                    faceIndex,
                    sameDirection: from === low
                });
            }
        });

        const neighbors = triangles.map(() => []);
        edgeFaces.forEach((incidents, key) => {
            if (incidents.length > 2) {

            }

            if (incidents.length !== 2) {
                return;
            }

            const [a, b] = incidents;

            const flipDifference =
                a.sameDirection === b.sameDirection;

            neighbors[a.faceIndex].push({
                faceIndex: b.faceIndex,
                flipDifference
            });

            neighbors[b.faceIndex].push({
                faceIndex: a.faceIndex,
                flipDifference
            });
        });

        const flipStates = new Array(triangles.length).fill(null);
        const components = [];

        for (let start = 0; start < triangles.length; start++) {
            if (flipStates[start] !== null) {
                continue;
            }

            const component = [];
            const queue = [start];
            flipStates[start] = false;

            while (queue.length > 0) {
                const faceIndex = queue.pop();
                component.push(faceIndex);

                neighbors[faceIndex].forEach(neighbor => {
                    const expectedFlip =
                        flipStates[faceIndex] !== neighbor.flipDifference;

                    if (flipStates[neighbor.faceIndex] === null) {
                        flipStates[neighbor.faceIndex] = expectedFlip;
                        queue.push(neighbor.faceIndex);
                    } else if (
                        flipStates[neighbor.faceIndex] !== expectedFlip
                    ) {
                        throw new Error(
                            "Mesh face winding is inconsistent"
                        );
                    }
                });
            }

            components.push(component);
        }

        triangles.forEach((triangle, faceIndex) => {
            if (flipStates[faceIndex]) {
                [triangle[1], triangle[2]] =
                    [triangle[2], triangle[1]];
            }
        });

        components.forEach(component => {
            const componentVertices = new Set();
            let closed = true;

            component.forEach(faceIndex => {
                const triangle = triangles[faceIndex];
                triangle.forEach(index => componentVertices.add(index));

                for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++) {
                    const from = triangle[edgeIndex];
                    const to = triangle[(edgeIndex + 1) % 3];
                    const key =
                        `${Math.min(from, to)}:${Math.max(from, to)}`;

                    if (edgeFaces.get(key).length !== 2) {
                        closed = false;
                    }
                }
            });

            const center = {
                x: 0,
                y: 0,
                z: 0
            };
            componentVertices.forEach(index => {
                center.x += vertices[index].x;
                center.y += vertices[index].y;
                center.z += vertices[index].z;
            });
            center.x /= componentVertices.size;
            center.y /= componentVertices.size;
            center.z /= componentVertices.size;

            let signedVolume = 0;
            let radialScore = 0;
            component.forEach(faceIndex => {
                const triangle = triangles[faceIndex];
                const a = vertices[triangle[0]];
                const b = vertices[triangle[1]];
                const c = vertices[triangle[2]];
                signedVolume += this.signedTetrahedronVolume(a, b, c);

                const normal = this.cross(
                    this.subtract(b, a),
                    this.subtract(c, a)
                );
                const faceCenter = {
                    x: (a.x + b.x + c.x) / 3 - center.x,
                    y: (a.y + b.y + c.y) / 3 - center.y,
                    z: (a.z + b.z + c.z) / 3 - center.z
                };
                radialScore +=
                    normal.x * faceCenter.x +
                    normal.y * faceCenter.y +
                    normal.z * faceCenter.z;
            });

            const shouldFlip =
                closed
                    ? signedVolume < 0
                    : radialScore < 0;

            if (shouldFlip) {
                component.forEach(faceIndex => {
                    const triangle = triangles[faceIndex];
                    [triangle[1], triangle[2]] =
                        [triangle[2], triangle[1]];
                });
            }
        });

        return triangles;
    }

    createEdges(vertices, triangles) {
        const edgeMap = new Map();

        triangles.forEach(triangle => {
            for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++) {
                const a = triangle[edgeIndex];
                const b = triangle[(edgeIndex + 1) % 3];
                const low = Math.min(a, b);
                const high = Math.max(a, b);
                const key = `${low}:${high}`;

                if (edgeMap.has(key)) {
                    edgeMap.get(key).faceCount++;
                    continue;
                }

                const distance = this.distance(
                    vertices[low],
                    vertices[high]
                );

                if (!Number.isFinite(distance) || distance < 0.0001) {
                    throw new Error(
                        `Mesh contains an invalid edge between vertices ${low} and ${high}`
                    );
                }

                edgeMap.set(key, {
                    a: low,
                    b: high,
                    restLength: distance * this.springRestLengthRatio,
                    faceCount: 1,
                    direction: this.normalize(
                        this.subtract(vertices[high], vertices[low])
                    )
                });
            }
        });

        return Array.from(edgeMap.values());
    }

    createStitchConnectionEdges(mesh, vertexIndexById, vertices) {
        if (
            !Number.isFinite(this.minimumStitchDistance) ||
            !Number.isFinite(this.maximumStitchDistance) ||
            this.minimumStitchDistance < 0 ||
            this.maximumStitchDistance < this.minimumStitchDistance
        ) {
            throw new Error(
                "Stitch connection distance bounds are invalid"
            );
        }

        const edgeMap = new Map();
        const connections = [
            ...(mesh.parentEdges || []),
            ...(mesh.roundEdges || [])
        ];

        connections.forEach(connection => {
            const from = vertexIndexById.get(connection.from);
            const to = vertexIndexById.get(connection.to);
            if (from === undefined || to === undefined) {
                throw new Error(
                    "Stitch connection references a missing mesh vertex"
                );
            }

            if (from === to) {
                return;
            }

            const low = Math.min(from, to);
            const high = Math.max(from, to);
            const key = `${low}:${high}`;
            if (edgeMap.has(key)) {
                return;
            }

            const distance = this.distance(vertices[low], vertices[high]);
            if (!Number.isFinite(distance) || distance < 0.0001) {
                throw new Error(
                    `Stitch connection between vertices ${low} and ${high} has an invalid length`
                );
            }

            edgeMap.set(key, {
                a: low,
                b: high,
                minimumLength: this.minimumStitchDistance,
                maximumLength: this.maximumStitchDistance,
                direction: this.normalize(
                    this.subtract(vertices[high], vertices[low])
                )
            });
        });

        return Array.from(edgeMap.values());
    }

    createVertexWeights(mesh, vertexIndexById) {
        const weights = new Array(mesh.vertices.length).fill(1);

        (mesh.stitches || []).forEach(stitch => {
            const index = vertexIndexById.get(stitch.id);
            if (index === undefined) {
                return;
            }

            if (stitch.type === "CHAIN") {
                weights[index] = 0.35;
            } else if (stitch.type === "START" || stitch.type === "END") {
                weights[index] = 0.12;
            } else if (stitch.fixed) {
                weights[index] = 0;
            } else if (stitch.inflationWeight !== undefined) {
                if (
                    !Number.isFinite(stitch.inflationWeight) ||
                    stitch.inflationWeight < 0 ||
                    stitch.inflationWeight > 1
                ) {
                    throw new Error(
                        `Invalid inflation weight for stitch '${stitch.id}'`
                    );
                }

                weights[index] = stitch.inflationWeight;
            }
        });

        (mesh.constraintNodes || []).forEach(node => {
            if (node.fixed) {
                const index = vertexIndexById.get(node.id);
                if (index !== undefined) {
                    weights[index] = 0;
                }
            }
        });

        return weights;
    }

    createPoleVertexMap(mesh, vertexIndexById) {
        const poles = new Set();
        (mesh.stitches || []).forEach(stitch => {
            if (stitch.type !== "START" && stitch.type !== "END") {
                return;
            }

            const index = vertexIndexById.get(stitch.id);
            if (index !== undefined) {
                poles.add(index);
            }
        });

        return poles;
    }

    createVertexNeighbors(vertexCount, edges) {
        const neighbors = Array.from(
            { length: vertexCount },
            () => new Set()
        );

        edges.forEach(edge => {
            neighbors[edge.a].add(edge.b);
            neighbors[edge.b].add(edge.a);
        });

        return neighbors.map(set => Array.from(set));
    }

    calculateVertexScales(vertexCount, edges) {
        const sums = new Array(vertexCount).fill(0);
        const counts = new Array(vertexCount).fill(0);

        edges.forEach(edge => {
            sums[edge.a] += edge.restLength;
            sums[edge.b] += edge.restLength;
            counts[edge.a]++;
            counts[edge.b]++;
        });

        return sums.map(
            (sum, index) =>
                counts[index] > 0
                    ? sum / counts[index]
                    : 0
        );
    }

    createCheekPressureWeights(mesh, vertexIndexById, vertexScales) {
        const weights = new Array(mesh.vertices.length).fill(0);
        const eyes = (mesh.attachments || []).filter(
            attachment =>
                /^eye(?:\.[a-z0-9]+)?$/i.test(attachment.type || "") &&
                (attachment.tag === "a" || attachment.tag === "b")
        );
        const eyeA = eyes.find(attachment => attachment.tag === "a");
        const eyeB = eyes.find(attachment => attachment.tag === "b");

        if (!eyeA || !eyeB) {
            return weights;
        }

        const stitchById = new Map(
            (mesh.stitches || []).map(stitch => [stitch.id, stitch])
        );
        const latestEyeRound = Math.max(
            ...[...eyeA.stitchIds, ...eyeB.stitchIds]
                .map(id => stitchById.get(id)?.round)
                .filter(Number.isFinite)
        );

        if (!Number.isFinite(latestEyeRound)) {
            return weights;
        }

        const targetRound = latestEyeRound + 2;
        const childrenByParent = new Map();
        (mesh.parentEdges || []).forEach(edge => {
            if (!childrenByParent.has(edge.from)) {
                childrenByParent.set(edge.from, []);
            }
            childrenByParent.get(edge.from).push(edge.to);
        });

        const findDescendantsAtTargetRound = startId => {
            const descendants = new Set();
            const visited = new Set([startId]);
            const pending = [startId];

            while (pending.length > 0) {
                const id = pending.pop();
                const stitch = stitchById.get(id);
                if (!stitch || stitch.round >= targetRound) {
                    if (stitch?.round === targetRound) {
                        descendants.add(id);
                    }
                    continue;
                }

                for (const childId of childrenByParent.get(id) || []) {
                    if (!visited.has(childId)) {
                        visited.add(childId);
                        pending.push(childId);
                    }
                }
            }

            return descendants;
        };

        const cheekCenters = [eyeA, eyeB].map(attachment => {
            const descendantIds = new Set();
            attachment.stitchIds.forEach(id => {
                findDescendantsAtTargetRound(id).forEach(
                    descendantId => descendantIds.add(descendantId)
                );
            });

            const indices = [...descendantIds]
                .map(id => vertexIndexById.get(id))
                .filter(index => index !== undefined);
            if (indices.length === 0) {
                return null;
            }

            const center = indices.reduce(
                (sum, index) => {
                    const vertex = mesh.vertices[index];
                    sum.x += vertex.x / indices.length;
                    sum.y += vertex.y / indices.length;
                    sum.z += vertex.z / indices.length;
                    return sum;
                },
                { x: 0, y: 0, z: 0 }
            );
            const localScale = indices.reduce(
                (sum, index) => sum + vertexScales[index] / indices.length,
                0
            );

            return {
                center,
                radius: Math.max(localScale * 1.25, 1)
            };
        }).filter(Boolean);

        cheekCenters.forEach(({ center, radius }) => {
            const radiusSquared = radius * radius;
            mesh.vertices.forEach((vertex, index) => {
                const dx = vertex.x - center.x;
                const dy = vertex.y - center.y;
                const dz = vertex.z - center.z;
                const influence = Math.exp(
                    -0.5 * (dx * dx + dy * dy + dz * dz) /
                        radiusSquared
                );
                weights[index] = Math.max(weights[index], influence);
            });
        });

        return weights;
    }

    calculateVertexNormals(vertices, triangles) {
        const normals = vertices.map(
            () => ({ x: 0, y: 0, z: 0 })
        );

        triangles.forEach(triangle => {
            const a = vertices[triangle[0]];
            const b = vertices[triangle[1]];
            const c = vertices[triangle[2]];
            const normal = this.cross(
                this.subtract(b, a),
                this.subtract(c, a)
            );
            const length = this.length(normal);

            if (length < 0.000001) {
                throw new Error(
                    "Stuffing inflation encountered a degenerate face"
                );
            }

            triangle.forEach(index => {
                normals[index].x += normal.x;
                normals[index].y += normal.y;
                normals[index].z += normal.z;
            });
        });

        return normals.map(normal => {
            const length = this.length(normal);
            return length < 0.000001
                ? null
                : {
                    x: normal.x / length,
                    y: normal.y / length,
                    z: normal.z / length
                };
        });
    }

    applyStuffingPressure(
        mesh,
        triangles,
        vertexIndexById,
        vertexScales,
        weights,
        cheekPressureWeights,
        pressureLevel
    ) {
        const normals =
            this.calculateVertexNormals(mesh.vertices, triangles);
        const roundDirections =
            new Array(mesh.vertices.length).fill(null);

        (mesh.rounds || []).forEach(round => {
            const ring = round.stitchIds
                .map(id => ({
                    stitch: mesh.stitches.find(item => item.id === id),
                    index: vertexIndexById.get(id)
                }))
                .filter(item =>
                    item.stitch &&
                    item.index !== undefined &&
                    item.stitch.type !== "CHAIN" &&
                    item.stitch.type !== "START" &&
                    item.stitch.type !== "END"
                );

            if (ring.length < 3) {
                return;
            }

            const center = ring.reduce(
                (sum, item) => {
                    sum.x += mesh.vertices[item.index].x / ring.length;
                    sum.z += mesh.vertices[item.index].z / ring.length;
                    return sum;
                },
                { x: 0, z: 0 }
            );
            const radiusSquared = ring.reduce(
                (sum, item) => {
                    const vertex = mesh.vertices[item.index];
                    sum.x +=
                        Math.pow(vertex.x - center.x, 2) / ring.length;
                    sum.z +=
                        Math.pow(vertex.z - center.z, 2) / ring.length;
                    return sum;
                },
                { x: 0, z: 0 }
            );

            ring.forEach(item => {
                const vertex = mesh.vertices[item.index];
                const surfaceNormal = normals[item.index];
                if (!surfaceNormal) {
                    return;
                }

                const radial = this.normalize({
                    x: (vertex.x - center.x) /
                        Math.max(radiusSquared.x, 0.0001),
                    y: 0,
                    z: (vertex.z - center.z) /
                        Math.max(radiusSquared.z, 0.0001)
                });
                roundDirections[item.index] = this.normalize({
                    x: radial.x * 0.75 + surfaceNormal.x * 0.25,
                    y: surfaceNormal.y * 0.25,
                    z: radial.z * 0.75 + surfaceNormal.z * 0.25
                });
            });
        });

        mesh.vertices.forEach((vertex, index) => {
            if (weights[index] === 0 || !normals[index]) {
                return;
            }

            const roundDirection = roundDirections[index];
            const direction = roundDirection || normals[index];
            const pressureRate =
                roundDirection
                    ? this.pressureRate
                    : this.surfacePressureRate;
            const step =
                vertexScales[index] *
                pressureRate *
                pressureLevel *
                weights[index];

            vertex.x += direction.x * step;
            vertex.y += direction.y * step;
            vertex.z += direction.z * step;

            const cheekStep =
                vertexScales[index] *
                this.pressureRate *
                pressureLevel *
                weights[index] *
                cheekPressureWeights[index];
            vertex.x += normals[index].x * cheekStep;
            vertex.y += normals[index].y * cheekStep;
            vertex.z += normals[index].z * cheekStep;
        });
    }

    solveEdgeSprings(vertices, edges, weights, vertexScales) {
        const corrections = vertices.map(
            () => ({ x: 0, y: 0, z: 0 })
        );

        edges.forEach(edge => {
            const weightA = weights[edge.a];
            const weightB = weights[edge.b];
            const totalWeight = weightA + weightB;
            if (totalWeight === 0) {
                return;
            }

            const a = vertices[edge.a];
            const b = vertices[edge.b];
            const difference = this.subtract(b, a);
            const distance = this.length(difference);
            if (distance < 0.000001) {
                return;
            }

            const direction = this.normalize(difference);
            const extension =
                (distance - edge.restLength) * this.springStiffness;
            const moveA = extension * weightA / totalWeight;
            const moveB = extension * weightB / totalWeight;

            corrections[edge.a].x += direction.x * moveA;
            corrections[edge.a].y += direction.y * moveA;
            corrections[edge.a].z += direction.z * moveA;
            corrections[edge.b].x -= direction.x * moveB;
            corrections[edge.b].y -= direction.y * moveB;
            corrections[edge.b].z -= direction.z * moveB;
        });

        corrections.forEach((correction, index) => {
            const length = this.length(correction);
            const maximumStep =
                vertexScales[index] * this.springStepLimitRatio;
            const scale =
                length > maximumStep
                    ? maximumStep / length
                    : 1;

            vertices[index].x += correction.x * scale;
            vertices[index].y += correction.y * scale;
            vertices[index].z += correction.z * scale;
        });
    }

    calculateMaxMovement(vertices, previousPositions) {
        let maximum = 0;
        vertices.forEach((vertex, index) => {
            maximum = Math.max(
                maximum,
                this.distance(vertex, previousPositions[index])
            );
        });
        return maximum;
    }

    applyBending(vertices, neighbors, weights, poleVertices) {
        const positions = vertices.map(
            vertex => ({ x: vertex.x, y: vertex.y, z: vertex.z })
        );

        vertices.forEach((vertex, index) => {
            const adjacent = neighbors[index];
            if (weights[index] === 0 || adjacent.length < 3) {
                return;
            }

            const average = adjacent.reduce(
                (sum, neighborIndex) => {
                    sum.x += positions[neighborIndex].x;
                    sum.y += positions[neighborIndex].y;
                    sum.z += positions[neighborIndex].z;
                    return sum;
                },
                { x: 0, y: 0, z: 0 }
            );
            average.x /= adjacent.length;
            average.y /= adjacent.length;
            average.z /= adjacent.length;

            const poleMultiplier =
                poleVertices.has(index)
                    ? this.poleBendingMultiplier
                    : 1;
            const amount =
                this.bendingStiffness * weights[index] * poleMultiplier;

            vertex.x += (average.x - positions[index].x) * amount;
            vertex.y += (average.y - positions[index].y) * amount;
            vertex.z += (average.z - positions[index].z) * amount;
        });
    }

    solveEdgeBounds(vertices, edges, vertexWeights, iterations) {
        for (let iteration = 0; iteration < iterations; iteration++) {
            let changed = false;

            edges.forEach(edge => {
                const a = vertices[edge.a];
                const b = vertices[edge.b];
                const weightA = vertexWeights[edge.a];
                const weightB = vertexWeights[edge.b];
                const totalWeight = weightA + weightB;

                if (totalWeight === 0) {
                    return;
                }

                let direction = this.subtract(b, a);
                let distance = this.length(direction);

                if (distance < 0.000001) {
                    direction = edge.direction;
                    distance = 0;
                } else {
                    direction = this.normalize(direction);
                }

                const targetLength =
                    distance < edge.minimumLength
                        ? edge.minimumLength
                        : distance > edge.maximumLength
                            ? edge.maximumLength
                            : distance;

                if (targetLength === distance) {
                    return;
                }

                const correction = targetLength - distance;
                const moveA = weightA / totalWeight;
                const moveB = weightB / totalWeight;

                a.x -= direction.x * correction * moveA;
                a.y -= direction.y * correction * moveA;
                a.z -= direction.z * correction * moveA;
                b.x += direction.x * correction * moveB;
                b.y += direction.y * correction * moveB;
                b.z += direction.z * correction * moveB;
                changed = true;
            });

            if (!changed) {
                return;
            }
        }
    }

    validateEdgeBounds(vertices, edges) {
        edges.forEach(edge => {
            const distance =
                this.distance(vertices[edge.a], vertices[edge.b]);
            const tolerance =
                Math.max(edge.maximumLength, 1) * 0.001;

            if (
                !Number.isFinite(distance) ||
                distance < edge.minimumLength - tolerance ||
                distance > edge.maximumLength + tolerance
            ) {
                console.error("Edge bounds violation", {
                    vertexA: vertices[edge.a].id,
                    vertexB: vertices[edge.b].id,
                    distance,
                    minimum: edge.minimumLength,
                    maximum: edge.maximumLength
                });

                throw new Error(
                    "Stuffing inflation could not satisfy mesh edge bounds"
                );
            }
        });
    }

    solveFlatClosures(
        mesh,
        vertexIndexById,
        vertexWeights
    ) {

        if (!mesh.flatClosures?.length) {
            return;
        }

        const vertices = mesh.vertices;

        for (
            let iteration = 0;
            iteration < this.flatClosureIterations;
            iteration++
        ) {

            for (const closure of mesh.flatClosures) {

                for (const [leftId, rightId] of closure.pairs) {

                    const indexA = vertexIndexById.get(leftId);
                    const indexB = vertexIndexById.get(rightId);

                    if (
                        indexA === undefined ||
                        indexB === undefined
                    ) {
                        continue;
                    }

                    const a = vertices[indexA];
                    const b = vertices[indexB];

                    const weightA = vertexWeights[indexA];
                    const weightB = vertexWeights[indexB];

                    const totalWeight = weightA + weightB;

                    if (totalWeight <= 0) {
                        continue;
                    }

                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const dz = b.z - a.z;

                    const distance = Math.hypot(
                        dx,
                        dy,
                        dz
                    );

                    if (distance < 1e-8) {
                        continue;
                    }

                    // 목표 거리보다 멀어졌을 때만 당김
                    if (distance <= this.flatClosureDistance) {
                        continue;
                    }

                    const correction =
                        (distance - this.flatClosureDistance) /
                        distance *
                        this.flatClosureStiffness;

                    const moveA =
                        weightA / totalWeight;

                    const moveB =
                        weightB / totalWeight;

                    a.x += dx * correction * moveA;
                    a.y += dy * correction * moveA;
                    a.z += dz * correction * moveA;

                    b.x -= dx * correction * moveB;
                    b.y -= dy * correction * moveB;
                    b.z -= dz * correction * moveB;
                }
            }
        }
    }

    syncGraphPositions(mesh) {
        const positions = new Map(
            mesh.vertices.map(vertex => [vertex.id, vertex])
        );

        [...(mesh.stitches || []), ...(mesh.constraintNodes || [])]
            .forEach(node => {
                const position = positions.get(node.id);
                if (!position) {
                    return;
                }

                node.x = position.x;
                node.y = position.y;
                node.z = position.z;
            });
    }

    signedTetrahedronVolume(a, b, c) {
        return (
            a.x * (b.y * c.z - b.z * c.y) +
            a.y * (b.z * c.x - b.x * c.z) +
            a.z * (b.x * c.y - b.y * c.x)
        ) / 6;
    }

    subtract(a, b) {
        return {
            x: a.x - b.x,
            y: a.y - b.y,
            z: a.z - b.z
        };
    }

    cross(a, b) {
        return {
            x: a.y * b.z - a.z * b.y,
            y: a.z * b.x - a.x * b.z,
            z: a.x * b.y - a.y * b.x
        };
    }

    normalize(vector) {
        const length = this.length(vector);
        return length < 0.000001
            ? { x: 0, y: 0, z: 0 }
            : {
                x: vector.x / length,
                y: vector.y / length,
                z: vector.z / length
            };
    }

    length(vector) {
        return Math.sqrt(
            vector.x * vector.x +
            vector.y * vector.y +
            vector.z * vector.z
        );
    }

    distance(a, b) {
        return this.length(this.subtract(a, b));
    }
}

window.StitchStuffingInflator = StitchStuffingInflator;
