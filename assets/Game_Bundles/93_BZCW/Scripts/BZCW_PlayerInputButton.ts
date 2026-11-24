import { _decorator, Component, Node, EventTouch } from 'cc';
import { BZCW_PlayerController } from './BZCW_PlayerController';
const { ccclass, property } = _decorator;

@ccclass('BZCW_PlayerInputButton')
export class BZCW_PlayerInputButton extends Component {
    @property(BZCW_PlayerController) player: BZCW_PlayerController | null = null;
    @property horizontal = 0;
    @property forward = 0;
    onEnable() {
        this.node.on(Node.EventType.TOUCH_START, this.press, this);
        this.node.on(Node.EventType.TOUCH_END, this.release, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.release, this);
    }
    onDisable() {
        this.node.off(Node.EventType.TOUCH_START, this.press, this);
        this.node.off(Node.EventType.TOUCH_END, this.release, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.release, this);
        this.release();
    }
    private press(e: EventTouch) { this.player?.setTouchAxis(this.node.uuid, this.horizontal, this.forward); e.propagationStopped = true; }
    private release() { this.player?.setTouchAxis(this.node.uuid, 0, 0); }
}
