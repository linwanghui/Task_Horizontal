import { _decorator, Component, Node } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('BZCW_PetWorldArea')
export class BZCW_PetWorldArea extends Component {
    @property length = 20.67515;
    @property biome = 'Forest';
    @property sourceModule = '';
    @property({type: Node}) entry: Node | null = null;
    @property({type: Node}) exit: Node | null = null;
}
