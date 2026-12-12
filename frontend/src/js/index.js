// Wire index page CTAs to navigation flow

const goToLogin = (returnTo) => {
  const url = new URL('/login', location.origin);
  if(returnTo) url.searchParams.set('returnTo', returnTo);
  location.href = url.toString();
};

document.addEventListener('DOMContentLoaded', ()=>{
  const finTile = document.getElementById('tile-fin');
  const getStarted = document.getElementById('get-started-btn');
  if(finTile){
    finTile.addEventListener('click', ()=>{
      // If user not authenticated they'll be redirected from dashboard page by guard
      location.href = '/areas-mentorias';
    });
  }
  if(getStarted){
    getStarted.addEventListener('click', ()=>{
      // send user to dashboard, but prefer login if not authenticated (login page will return)
      const intended = '/';
      goToLogin(intended);
    });
  }
});
