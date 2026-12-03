class AssemblyTreeBuilder {
    build(graphs) {
        const partMap = new Map();
        graphs.forEach(
            graph => {
                partMap.set(
                    graph.part,
                    graph
                );
            }
        );

        const mountedParts = new Set();
        const roots = [];

        graphs.forEach(
            graph => {
                const node = this.createNode(
                        graph,
                        partMap,
                        mountedParts
                    );

                roots.push(node);
            }
        );

        const rootNodes = roots.filter(
                node => !mountedParts.has(
                        node.part
                    )
            );

        if ( rootNodes.length === 1 ) {
            return rootNodes[0];
        }

        return {
            part: "__ROOT__",
            children: rootNodes
        };
    }

    createNode(
        graph,
        partMap,
        mountedParts
    ) {

        const node = {
            part: graph.part,
            children: []
        };

        if (
            !graph.attachments
        ) {
            return node;
        }

        graph.attachments.forEach(
            attachment => {

                const attachmentId =
                    attachment.id;

                const childPart =
                    attachmentId.split(":")[0];

                const childGraph =
                    partMap.get(
                        childPart
                    );

                if (
                    !childGraph
                ) {
                    return;
                }

                mountedParts.add(
                    childPart
                );

                node.children.push(
                    {
                        part: childPart,
                        attachment:
                            attachmentId,
                        children:
                            this.createNode(
                                childGraph,
                                partMap,
                                mountedParts
                            ).children
                    }
                );

            }
        );

        return node;
    }
}

window.AssemblyTreeBuilder =
    AssemblyTreeBuilder;