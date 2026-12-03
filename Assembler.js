class Assembler {

    assemble(
        tree,
        parts
    ) {

        const partMap =
            new Map();

        parts.forEach(
            part => {

                partMap.set(
                    part.part,
                    part
                );

            }
        );

        return this.build(
            tree,
            partMap
        );
    }

    build(
        node,
        partMap
    ) {

        let parentPart =
            structuredClone(
                partMap.get(
                    node.part
                )
            );

        if (
            !node.children
        ) {
            return parentPart;
        }

        node.children.forEach(
            childNode => {

                const childPart =
                    this.build(
                        childNode,
                        partMap
                    );

                parentPart = merge(
                    parentPart,
                    childNode.attachment,
                    childPart
                );

            }
        );

        return parentPart;
    }

}

function merge(
    parentPat, att, childPat
) {
    const parentAttachmentInfo = new AttachmentNormalBuilder().build(parentPat);
    const childMountInfo = new PartMountInfoBuilder().build(childPat);
    const result = new AssemblyBuilder().assemble(parentPat, parentAttachmentInfo.find( a => a.id === att ), childPat, childMountInfo);
    return result;
}

window.Assembler =
    Assembler;
