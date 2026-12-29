class TopologyMeshBuilder {
    build(graph) {
        graph.vertices = [];
        graph.triangles = [];
        this.graph = graph;
        
        this.byId = new Map((graph.stitches || []).map(s => [s.id, s]));
        this.faces = new Set();
        
        for (const s of graph.stitches || []) {
            this.vertex(s);
        }

        for (const n of graph.constraintNodes || []) {
            if (Number.isFinite(n.x) && Number.isFinite(n.y) && Number.isFinite(n.z)) {
                this.vertex(n);
            }
        }

        const foundationIds = new Set((graph.chainNodes || []).map(n => n.stitchId));

        const isChain = (graph.chainNodes || []).length > 0 && (graph.stitches || []).some(s => s.chainAnchorIndex !== undefined);

        if (isChain) {
            this.createChainFoundationFaces(graph, foundationIds);
        }

        // Subsequent rounds and normal circular work: join adjacent parents
        // to their ordered children, supporting 1:N and N:1 changes.
        this.createRoundFaces(graph, foundationIds);
        this.createConstraintFaces(graph);
        this.createJoinedFoundationFaces(graph);
        this.orientFaces(graph);
        this.createFlatClosureFaces(graph);
        return graph;
    }

    vertex(s) {
        if (![s.x, s.y, s.z].every(Number.isFinite)) {
            return;
        }

        if (this.graph.vertices.some(v => v.id === s.id)) {
            return;
        }
        
        this.graph.vertices.push({ id: s.id, x: s.x, y: s.y, z: s.z, color: s.color || 'white' });
    }

    triangle(a, b, c) {
        const ids = [a?.id ?? a, b?.id ?? b, c?.id ?? c];
        if (ids.some(id => id === undefined || id === null) || new Set(ids).size !== 3) return;
        const vertices = ids.map(id => this.byId.get(id) || (this.graph.constraintNodes || []).find(n => n.id === id));
        if (vertices.some(v => !v || ![v.x, v.y, v.z].every(Number.isFinite))) return;
        const [p, q, r] = vertices;
        const ux = q.x-p.x, uy = q.y-p.y, uz = q.z-p.z;
        const vx = r.x-p.x, vy = r.y-p.y, vz = r.z-p.z;
        const area2 = Math.hypot(uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx);
        if (area2 < 1e-7) return;
        const key = [...ids].map(String).sort().join('|');
        if (this.faces.has(key)) return;
        this.faces.add(key);
        this.graph.triangles.push(ids);
    }

    createChainFoundationFaces(graph, foundationIds) {

        const anchors = new Map(
            (graph.chainNodes || []).map(node => [
                node.index,
                this.byId.get(node.stitchId)
            ])
        );

        const groups = new Map();

        // 1. 사슬 위치별 코 분류
        for (const stitch of graph.stitches) {

            if (stitch.chainAnchorIndex === undefined) {
                continue;
            }

            const index = stitch.chainAnchorIndex;

            if (!groups.has(index)) {
                groups.set(index, {
                    front: [],
                    back: [],
                    tip: []
                });
            }

            let side = stitch.chainSide;

            if (side === "forward") {
                side = "front";
            }

            if (side === "reverse") {
                side = "back";
            }

            if (!groups.get(index)[side]) {
                throw new Error(
                    `Unknown chain side: ${side}`
                );
            }

            groups.get(index)[side].push(stitch);
        }

        const indices = [...groups.keys()]
            .sort((a, b) => a - b);

        if (indices.length === 0) {
            return;
        }

        // 2. 끝부분 찾기
        const tipIndices = indices.filter(
            index => groups.get(index).tip.length > 0
        );

        const end = tipIndices.length > 0
            ? tipIndices[tipIndices.length - 1]
            : indices[indices.length - 1];

        const first = indices[0];

        // 3. 클러스터 내부 삼각형
        const createClusterFaces = (
            anchor,
            children,
            side
        ) => {

            if (!anchor || children.length < 2) {
                return;
            }

            for (let i = 0; i < children.length - 1; i++) {

                if (side === "back") {

                    this.triangle(
                        anchor,
                        children[i + 1],
                        children[i]
                    );

                } else {

                    this.triangle(
                        anchor,
                        children[i],
                        children[i + 1]
                    );
                }
            }
        };

        // 4. 사슬 사이의 면 생성
        const createBridgeFaces = (
            anchorA,
            anchorB,
            childrenA,
            childrenB,
            side
        ) => {

            if (
                !anchorA ||
                !anchorB ||
                childrenA.length === 0 ||
                childrenB.length === 0
            ) {
                return;
            }

            const childA = side === "back"
                ? childrenA[0]
                : childrenA[childrenA.length - 1];

            const childB = side === "back"
                ? childrenB[childrenB.length - 1]
                : childrenB[0];

            if (side === "front") {

                this.triangle(
                    anchorA,
                    anchorB,
                    childB
                );

                this.triangle(
                    anchorA,
                    childB,
                    childA
                );

            } else {

                this.triangle(
                    anchorA,
                    childB,
                    anchorB
                );

                this.triangle(
                    anchorA,
                    childA,
                    childB
                );
            }
        };

        // 5. 앞면과 뒷면 처리
        for (const side of ["front", "back"]) {

            const ordered = indices.filter(
                index =>
                    index < end &&
                    groups.get(index)[side].length > 0
            );

            // 각 사슬에 연결된 CLUSTER 내부 면
            for (const index of ordered) {

                const anchor = anchors.get(index);
                const children = groups.get(index)[side];

                createClusterFaces(
                    anchor,
                    children,
                    side
                );
            }

            // 인접 사슬 사이의 사각형 면
            for (let i = 0; i < ordered.length - 1; i++) {

                const indexA = ordered[i];
                const indexB = ordered[i + 1];

                createBridgeFaces(
                    anchors.get(indexA),
                    anchors.get(indexB),
                    groups.get(indexA)[side],
                    groups.get(indexB)[side],
                    side
                );
            }
        }

        // 6. 끝부분 CLUSTER 처리
        const tipStitches =
            groups.get(end)?.tip || [];

        const tipAnchor = anchors.get(end);

        if (tipStitches.length > 0 && tipAnchor) {

            // 클러스터 순서 보장
            tipStitches.sort(
                (a, b) =>
                    (a.chainClusterIndex ?? a.clusterIndex ?? 0) -
                    (b.chainClusterIndex ?? b.clusterIndex ?? 0)
            );

            const frontIndex = [...indices]
                .reverse()
                .find(
                    index =>
                        index < end &&
                        groups.get(index).front.length > 0
                );

            const backIndex = [...indices]
                .reverse()
                .find(
                    index =>
                        index < end &&
                        groups.get(index).back.length > 0
                );

            const frontLast = frontIndex !== undefined
                ? groups.get(frontIndex).front.at(-1)
                : null;

            const backFirst = backIndex !== undefined
                ? groups.get(backIndex).back[0]
                : null;

            // 끝부분 경계 순서
            const boundary = [
                frontLast,
                ...tipStitches,
                backFirst
            ].filter(Boolean);

            // 끝부분 CLUSTER 내부 면만 생성
            for (let i = 0; i < tipStitches.length - 1; i++) {

                this.triangle(
                    tipAnchor,
                    tipStitches[i],
                    tipStitches[i + 1]
                );
            }


            const previousAnchor = anchors.get(end - 1);
            if (previousAnchor && tipAnchor && tipStitches.length) {

                const firstTip = tipStitches[0];
                const lastTip = tipStitches[tipStitches.length - 1];

                // 앞면 사각형
                if (frontLast) {

                    this.triangle(
                        previousAnchor,
                        tipAnchor,
                        firstTip
                    );

                    this.triangle(
                        previousAnchor,
                        firstTip,
                        frontLast
                    );
                }

                // 뒷면 사각형
                if (backFirst) {

                    this.triangle(
                        previousAnchor,
                        lastTip,
                        tipAnchor
                    );

                    this.triangle(
                        previousAnchor,
                        backFirst,
                        lastTip
                    );
                }
            }
        }

        // 7. 시작 부분 닫기
        if (!graph.openSurface && first !== undefined) {

            const anchor = anchors.get(first);
            const group = groups.get(first);

            if (
                anchor &&
                group.front.length > 0 &&
                group.back.length > 0
            ) {

                const frontFirst = group.front[0];

                const backStitches = group.back;

                // INC 내부 면
                for (let i = 0; i < backStitches.length - 1; i++) {

                    this.triangle(
                        anchor,
                        backStitches[i],
                        backStitches[i + 1]
                    );
                }

                // 마지막 증가코와 앞면 시작코 연결
                this.triangle(
                    anchor,
                    backStitches[backStitches.length - 1],
                    frontFirst
                );
            }
        }

    }

    createRoundFaces(graph, foundationIds) {
        const rounds = graph.rounds || [];
        const stitchMap = this.byId;
        for (let ri=0; ri<rounds.length-1; ri++) {
            const parents = rounds[ri].stitchIds.map(id=>stitchMap.get(id)).filter(Boolean);
            const children = rounds[ri+1].stitchIds.map(id=>stitchMap.get(id)).filter(Boolean);
            if (!parents.length || !children.length) continue;
            // Foundation CH is not a normal closed ring.
            if (parents.some(p=>foundationIds.has(p.id))) continue;
            const parentIndex = new Map(parents.map((p,i)=>[p.id,i]));
            const childGroups = parents.map(()=>[]);
            for (const child of children) {
                const indexes = (child.parentIds || []).map(id=>parentIndex.get(id)).filter(i=>i!==undefined);
                for (const i of indexes) childGroups[i].push(child);
            }
            const closed = !graph.openSurface;
            const limit = closed ? parents.length : parents.length-1;
            for (let i=0; i<limit; i++) {
                const j=(i+1)%parents.length;
                const a=parents[i], b=parents[j];
                const ca=childGroups[i], cb=childGroups[j];
                // Fan across multiple children of the same parent.
                for (let k=0;k<ca.length-1;k++) this.triangle(a,ca[k],ca[k+1]);
                // Bridge adjacent parent columns. Shared children are common in DEC.
                if (ca.length && cb.length) {
                    const x=ca[ca.length-1], y=cb[0];
                    this.triangle(a,b,y);
                    if (x.id !== y.id) this.triangle(a,y,x);
                }
            }
        }
    }

    createConstraintFaces(graph) {
        for (const node of graph.constraintNodes || []) {
            if (!['MR','CLS'].includes(node.type) || ![node.x,node.y,node.z].every(Number.isFinite)) continue;
            const connected = [...new Set((graph.constraintEdges || [])
                .filter(e=>e.from===node.id || e.to===node.id)
                .map(e=>e.from===node.id ? e.to : e.from))];
            if (connected.length < 3) continue;
            for (let i=0;i<connected.length;i++) {
                const a=connected[i], b=connected[(i+1)%connected.length];
                if (node.type==='MR') this.triangle(node.id,b,a);
                else this.triangle(node.id,a,b);
            }
        }
    }

    createJoinedFoundationFaces(graph) {
        const f=graph.joinFoundation;
        if (!f?.anchors || !f?.stitches) return;
        const byIds = ids => (ids || []).map(id=>this.byId.get(id));
        const leftAnchors = byIds(f.anchors.left);
        const chainAnchors = byIds(f.anchors.chain);
        const rightAnchors = byIds(f.anchors.right);
        const leftRound = byIds(f.stitches.left);
        const frontBridge = byIds(f.stitches.bridgeFront);
        const rightRound = byIds(f.stitches.right);
        const backBridge = byIds(f.stitches.bridgeBack);

        if (
            [
                ...leftAnchors,
                ...chainAnchors,
                ...rightAnchors,
                ...leftRound,
                ...frontBridge,
                ...rightRound,
                ...backBridge
            ].some(stitch => !stitch)
        ) {
            throw new Error(
                "Joined-leg foundation contains a missing stitch"
            );
        }

        const addQuad = (parentA, parentB, childA, childB) => {
            this.triangle(parentA, parentB, childB);
            this.triangle(parentA, childB, childA);
        };

        for (let index = 0; index < leftAnchors.length - 1; index++) {
            addQuad(
                leftAnchors[index],
                leftAnchors[index + 1],
                leftRound[index],
                leftRound[index + 1]
            );
        }
        for (let index = 0; index < rightAnchors.length - 1; index++) {
            addQuad(
                rightAnchors[index],
                rightAnchors[index + 1],
                rightRound[index],
                rightRound[index + 1]
            );
        }

        const lastChainIndex = chainAnchors.length - 1;
        addQuad(
            leftAnchors[leftAnchors.length - 1],
            chainAnchors[0],
            leftRound[leftRound.length - 1],
            frontBridge[0]
        );
        addQuad(
            chainAnchors[0],
            leftAnchors[0],
            backBridge[backBridge.length - 1],
            leftRound[0]
        );
        addQuad(
            chainAnchors[lastChainIndex],
            rightAnchors[0],
            frontBridge[frontBridge.length - 1],
            rightRound[0]
        );
        addQuad(
            rightAnchors[rightAnchors.length - 1],
            chainAnchors[lastChainIndex],
            rightRound[rightRound.length - 1],
            backBridge[0]
        );

        for (let index = 0; index < lastChainIndex; index++) {
            addQuad(
                chainAnchors[index],
                chainAnchors[index + 1],
                frontBridge[index],
                frontBridge[index + 1]
            );

            const backIndex = backBridge.length - index - 1;
            addQuad(
                chainAnchors[index],
                chainAnchors[index + 1],
                backBridge[backIndex],
                backBridge[backIndex - 1]
            );
        }

        this.triangle(
            leftAnchors[leftAnchors.length - 1],
            chainAnchors[0],
            leftAnchors[0]
        );
        this.triangle(
            rightAnchors[rightAnchors.length - 1],
            chainAnchors[lastChainIndex],
            rightAnchors[0]
        );
    }

    orientFaces(graph) {
        const edgeFaces = new Map();
        graph.triangles.forEach((triangle, faceIndex) => {
            for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++) {
                const from = triangle[edgeIndex];
                const to = triangle[(edgeIndex + 1) % 3];
                const key = [String(from), String(to)].sort().join(":");
                if (!edgeFaces.has(key)) {
                    edgeFaces.set(key, []);
                }
                edgeFaces.get(key).push({
                    faceIndex,
                    sameDirection: String(from) === key.split(":")[0]
                });
            }
        });

        const neighbors = graph.triangles.map(() => []);
        edgeFaces.forEach((incidents, key) => {
            if (incidents.length > 2) {

                return;
            }

            if (incidents.length !== 2) {
                return;
            }

            const [a, b] = incidents;
            const flipDifference = a.sameDirection === b.sameDirection;
            neighbors[a.faceIndex].push({
                faceIndex: b.faceIndex,
                flipDifference
            });
            neighbors[b.faceIndex].push({
                faceIndex: a.faceIndex,
                flipDifference
            });
        });

        const flipStates = new Array(graph.triangles.length).fill(null);
        for (let start = 0; start < graph.triangles.length; start++) {
            if (flipStates[start] !== null) {
                continue;
            }

            const queue = [start];
            flipStates[start] = false;
            while (queue.length > 0) {
                const faceIndex = queue.pop();
                for (const neighbor of neighbors[faceIndex]) {
                    const expectedFlip =
                        flipStates[faceIndex] !== neighbor.flipDifference;
                    if (flipStates[neighbor.faceIndex] === null) {
                        flipStates[neighbor.faceIndex] = expectedFlip;
                        queue.push(neighbor.faceIndex);
                    } else if (
                        flipStates[neighbor.faceIndex] !== expectedFlip
                    ) {
                        throw new Error(
                            "Topology mesh face winding is inconsistent"
                        );
                    }
                }
            }
        }

        graph.triangles.forEach((triangle, faceIndex) => {
            if (flipStates[faceIndex]) {
                [triangle[1], triangle[2]] =
                    [triangle[2], triangle[1]];
            }
        });
    }

    createFlatClosureFaces(graph) {

        if (!graph.flatClosures?.length) {
            return;
        }

        for (const closure of graph.flatClosures) {

            const ids = closure.stitchIds;
            const n = ids.length;

            for (let i = 1; i < n / 2; i++) {

                const a = ids[i - 1];
                const b = ids[i];
                const c = ids[n - i];

                this.triangle(a, b, c);

                if (i > 1) {
                    const d = ids[n - i + 1];

                    this.triangle(
                        a,
                        c,
                        d
                    );
                }
            }

            this.triangle(
                ids[n / 2 - 1],
                ids[n / 2],
                ids[n / 2 + 1]
            );
        }
    }
}
window.TopologyMeshBuilder = TopologyMeshBuilder;
