class AssemblyBuilder {
    assemble(
        targetGraph,
        attachmentInfo,
        sourceGraph,
        mountInfo
    ) {

        // console.log(
        //     "attachmentInfo", JSON.stringify(attachmentInfo)
        // );

        // console.log(
        //     "mountInfo", JSON.stringify(mountInfo)
        // );

        const clonedGraph = this.cloneGraph( sourceGraph );
        this.remapGraphIds( targetGraph, clonedGraph );
        const rotationHelper = new RotationHelper();
            rotationHelper.rotateGraphByVectors(
                clonedGraph,
                mountInfo.axis,
                attachmentInfo.normal,
                mountInfo.mountCenter
            );

        // 2. [여기에 삽입] 중심축(attachmentInfo.normal)을 기준으로 180도(Math.PI) 추가 회전합니다.
        // (조건부로 돌리려면 if (needFlip) 등으로 감싸주세요)
            rotationHelper.rotateGraphAroundAxis(
                clonedGraph,
            attachmentInfo.normal,   // 회전축 (이미 정렬되었으므로 normal을 축으로 사용)
            Math.PI,                 // 180도 (라디안 값)
            mountInfo.mountCenter    // 회전 중심점 (아직 translate 전이므로 mountCenter 기준)
        );

        this.translate(
            clonedGraph,
            mountInfo.mountCenter,
            attachmentInfo.center
        );

        return this.mergeGraphs(
            targetGraph,
            clonedGraph
        );
    }

    cloneGraph( sourceGraph ) {
        return {
            part: sourceGraph.part,
            mount: sourceGraph.mount ? { ...sourceGraph.mount } : null,
            stitches: sourceGraph.stitches?.map(
                    stitch => ({
                        ...stitch,
                        parentIds:[ ...stitch.parentIds ]
                    })
                ) ?? [],
            rounds: sourceGraph.rounds?.map(
                    round => ({
                        round: round.round,
                        stitchIds:[ ...round.stitchIds ]
                    })
                ) ?? [],
            roundEdges: sourceGraph.roundEdges?.map(
                    edge => ({ ...edge })
                ) ?? [],
            parentEdges: sourceGraph.parentEdges?.map(
                    edge => ({ ...edge })
                ) ?? [],
            attachments:
                sourceGraph.attachments?.map(
                    attachment => ({
                        ...attachment,
                        stitchIds:[
                            ...attachment.stitchIds
                        ]
                    })
                ) ?? [],
            vertices:
                sourceGraph.vertices?.map(
                    vertex => ({ ...vertex })
                ) ?? [],
            triangles:
                sourceGraph.triangles?.map(
                    triangle => [ ...triangle ]
                ) ?? []
        };
    }

    remapGraphIds( targetGraph, sourceGraph ) {
        const maxId =
            Math.max(
                0,
                ...targetGraph.stitches.map(
                    stitch =>
                        stitch.id
                )
            );

        const idMap =
            new Map();

        sourceGraph.stitches.forEach(
            stitch => {

                idMap.set(
                    stitch.id,
                    stitch.id + maxId
                );
            }
        );

        sourceGraph.stitches.forEach(
            stitch => {

                const oldId =
                    stitch.id;

                stitch.id =
                    idMap.get(
                        oldId
                    );

                stitch.parentIds =
                    stitch.parentIds.map(
                        parentId =>
                            idMap.get(
                                parentId
                            )
                    );
            }
        );

        const roundOffset = targetGraph.rounds.length;
        sourceGraph.rounds.forEach(
            round => {
                round.stitchIds =
                    round.stitchIds.map(
                        stitchId =>
                            idMap.get(
                                stitchId
                            )
                    );
                round.round = round.round + roundOffset;
            }
        );

        sourceGraph.roundEdges.forEach(
            edge => {

                edge.from =
                    idMap.get(
                        edge.from
                    );

                edge.to =
                    idMap.get(
                        edge.to
                    );
            }
        );

        sourceGraph.parentEdges.forEach(
            edge => {

                edge.from =
                    idMap.get(
                        edge.from
                    );

                edge.to =
                    idMap.get(
                        edge.to
                    );
            }
        );

        sourceGraph.attachments.forEach(
            attachment => {
                attachment.stitchIds =
                    attachment.stitchIds.map(
                        stitchId =>
                            idMap.get(
                                stitchId
                            )
                    );
            }
        );

        sourceGraph.vertices?.forEach(
            vertex => {

                vertex.id =
                    idMap.has(
                        vertex.id
                    )
                        ? idMap.get(
                            vertex.id
                        )
                        : vertex.id;
            }
        );

        sourceGraph.triangles =
            sourceGraph.triangles?.map(
                triangle =>

                    triangle.map(
                        vertexId =>
                            idMap.has(
                                vertexId
                            )
                                ? idMap.get(
                                    vertexId
                                )
                                : vertexId
                    )
            ) ?? [];
    }

    translate(

        graph,

        sourceCenter,

        targetCenter

    ) {

        const dx =
            targetCenter.x -
            sourceCenter.x;

        const dy =
            targetCenter.y -
            sourceCenter.y;

        const dz =
            targetCenter.z -
            sourceCenter.z;

        graph.stitches.forEach(
            stitch => {

                stitch.x += dx;
                stitch.y += dy;
                stitch.z += dz;
            }
        );

        graph.vertices?.forEach(
            vertex => {

                vertex.x += dx;
                vertex.y += dy;
                vertex.z += dz;
            }
        );
    }

    mergeGraphs(
        target,
        source
    ) {

        return {

            part:
                `${target.part}+${source.part}`,

            mount:
                target.mount,

            stitches:[

                ...(target.stitches ?? []),

                ...(source.stitches ?? [])
            ],

            rounds:[

                ...(target.rounds ?? []),

                ...(source.rounds ?? [])
            ],

            roundEdges:[

                ...(target.roundEdges ?? []),

                ...(source.roundEdges ?? [])
            ],

            parentEdges:[

                ...(target.parentEdges ?? []),

                ...(source.parentEdges ?? [])
            ],

            attachments:[

                ...(target.attachments ?? []),

                ...(source.attachments ?? [])
            ],

            vertices:[

                ...(target.vertices ?? []),

                ...(source.vertices ?? [])
            ],

            triangles:[

                ...(target.triangles ?? []),

                ...(source.triangles ?? [])
            ]
        };
    }
}

window.AssemblyBuilder =
    AssemblyBuilder;