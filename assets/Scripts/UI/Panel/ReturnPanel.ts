import { _decorator, Component, director, Node } from 'cc';
import { PanelBase } from '../../Framework/UI/PanelBase';
import { Panel, UIManager } from '../../Framework/Managers/UIManager';
import { ProjectEvent, ProjectEventManager } from '../../Framework/Managers/ProjectEventManager';
const { ccclass, property } = _decorator;

@ccclass('ReturnPanel')
export class ReturnPanel extends PanelBase {
    private onConfirm: (() => void) | undefined;
    private resolved = false;

    Show(onConfirm?: () => void): void {
        this.onConfirm = onConfirm;
        this.resolved = false;
        super.Show(this.node.getChildByName("弹板"));
        ProjectEventManager.emit(ProjectEvent.弹出窗口, "返回界面");
    }
    //点击是
    OnYesClick() {
        if (this.resolved) return;
        this.resolved = true;
        const onConfirm = this.onConfirm;
        this.onConfirm = undefined;
        UIManager.HidePanel(Panel.ReturnPanel);
        if (onConfirm) {
            onConfirm();
            return;
        }
        director.getScene().emit("退出游戏");
        director.loadScene("Start");
    }
    //点击否
    OnNoClick() {
        if (this.resolved) return;
        this.resolved = true;
        this.onConfirm = undefined;
        UIManager.HidePanel(Panel.ReturnPanel);

    }

}


