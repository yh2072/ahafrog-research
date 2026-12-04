Modal dialog; 30px corners, olive scrim, bouncy scale-in. Footer holds Buttons.

```jsx
<Dialog open={open} onClose={close} title="remove this plant?" footer={<><Button variant="ghost" onClick={close}>keep it</Button><Button variant="danger" onClick={confirm}>remove</Button></>}>this can't be undone.</Dialog>
```
