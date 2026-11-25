import {
    TAssessmentTaskName,
    TStudentAssessmentAnyItem,
    TStudentAssessmentItems,
} from "models/Activity/Items/TAssessmentItems";

interface TBlockItem {
    item: TStudentAssessmentAnyItem;
    itemId: number;
}

export const createAssessmentBlocks = (assessmentItems: TStudentAssessmentItems | undefined): TBlockItem[][] => {
    if (assessmentItems === undefined) {
        return [];
    }

    const blocks: TBlockItem[][] = [];
    let isItemInLastBlock = false;
    for (let i = 0; i < (assessmentItems.length || 0); i++) {
        const item = assessmentItems[i];

        if (item.name === TAssessmentTaskName.BLOCK_BEGIN) {
            isItemInLastBlock = true;
            blocks.push([]);
        } else if (item.name === TAssessmentTaskName.BLOCK_END) {
            isItemInLastBlock = false;
            blocks[blocks.length - 1].push({ item, itemId: i });
            continue;
        }

        if (isItemInLastBlock) {
            blocks[blocks.length - 1].push({ item, itemId: i });
        } else {
            blocks.push([{ item, itemId: i }]);
        }
    }

    return blocks;
};
