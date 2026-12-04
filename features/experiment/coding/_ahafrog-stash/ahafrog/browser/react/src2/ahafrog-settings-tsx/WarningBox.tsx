import { IconWarning } from '../sidebar-tsx/SidebarChat.js';


export const WarningBox = ({ text, onClick, className }: {text: string;onClick?: () => void;className?: string;}) => {

  return <div
    className={` ahafrog-text-ahafrog-warning ahafrog-brightness-90 ahafrog-opacity-90 ahafrog-w-fit ahafrog-text-xs ahafrog-text-ellipsis ${


    onClick ? `hover:ahafrog-brightness-75 ahafrog-transition-all ahafrog-duration-200 ahafrog-cursor-pointer` : ""} ahafrog-flex ahafrog-items-center ahafrog-flex-nowrap ${

    className} `}

    onClick={onClick}>

		<IconWarning
      size={14}
      className="ahafrog-mr-1 ahafrog-flex-shrink-0" />

		<span>{text}</span>
	</div>;
  // return <AhafrogSelectBox
  // 	options={[{ text: 'Please add a model!', value: null }]}
  // 	onChangeSelection={() => { }}
  // />
};